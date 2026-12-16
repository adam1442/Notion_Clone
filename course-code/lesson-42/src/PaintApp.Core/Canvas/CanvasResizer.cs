using PaintApp.Core.Artboards;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Canvas;

public enum CanvasResizeStatus
{
    /// <summary>The canvas changed; ONE undo step was pushed (or collected by the open group).</summary>
    Done,

    /// <summary>Nothing to do (same size, or the content already fits).</summary>
    NoChange,

    /// <summary>A side is below 1 or above <see cref="CanvasPlanner.MaxSide"/>.</summary>
    InvalidSize,

    /// <summary>The change would push an active artboard completely off the canvas. Nothing was touched.</summary>
    WouldEmptyArtboard,

    /// <summary>"Fit canvas to artboards" with no active artboard.</summary>
    NoArtboards,
}

/// <summary>What happened and where old content went: callers that keep coordinates of their own (vector shapes, a mirror axis) add the offset.</summary>
public readonly record struct CanvasResizeResult(CanvasResizeStatus Status, int OffsetX = 0, int OffsetY = 0)
{
    public bool Ok => Status is CanvasResizeStatus.Done or CanvasResizeStatus.NoChange;

    public bool Changed => Status == CanvasResizeStatus.Done;
}

/// <summary>
/// Changes the size of the canvas: every layer and every mask gets a NEW surface of the new size, the old pixels are copied to where the
/// plan says, artboard rectangles move with the content, and ONE <see cref="CanvasResizeCommand"/> remembers both worlds.
/// Our design (Adobe documents the dialog, not the algorithm):
/// <list type="bullet">
/// <item>layer pixels: the new area is transparent; pixels that fall outside are cut (and come back with Undo);</item>
/// <item>mask pixels: the new area is white = "reveal", so what you paint there later is not hidden by surprise;</item>
/// <item>artboards: rectangle + offset, clipped to the new canvas; a change that would leave an active board with nothing on the canvas is refused.</item>
/// </list>
/// The surfaces come from the same <see cref="ILayerSurfaceFactory"/> as the rest of the app, so a tiled document stays tiled
/// and an empty region costs no memory. Row order: <c>ReadPixels</c> and <c>WritePixels</c> of one surface use the same order, and rectangles
/// are always top-based, so a straight copy is right for CPU and GPU surfaces alike.
/// </summary>
public sealed class CanvasResizer(PaintDocument document, UndoStack history, ILayerSurfaceFactory factory)
{
    private const int BandRows = 256;   // copy in horizontal bands so a 16384-wide surface never needs a 16384 × 16384 buffer

    public CanvasResizeResult Resize(CanvasSize size, CanvasAnchor anchor) =>
        Apply(CanvasPlanner.Anchored(document.Size, size, anchor));

    /// <summary>Grows just enough that <paramref name="needed"/> (canvas coordinates) lies inside. NEVER shrinks.</summary>
    public CanvasResizeResult EnsureContains(PixelRect needed, int margin = 0) =>
        CanvasPlanner.ToContain(document.Size, needed, margin) is { } plan ? Apply(plan) : new CanvasResizeResult(CanvasResizeStatus.InvalidSize);

    /// <summary>Makes the canvas exactly the union of the active boards (+ margin). The only way to SHRINK to content.</summary>
    public CanvasResizeResult FitToArtboards(int margin = 0)
    {
        IReadOnlyList<Artboard> boards = document.Artboards.Active;
        if (boards.Count == 0) return new CanvasResizeResult(CanvasResizeStatus.NoArtboards);
        PixelRect union = boards[0].Bounds;
        for (int i = 1; i < boards.Count; i++) union = union.Union(boards[i].Bounds);
        return CanvasPlanner.ToFit(document.Size, union.Inflate(margin)) is { } plan ? Apply(plan) : new CanvasResizeResult(CanvasResizeStatus.InvalidSize);
    }

    public CanvasResizeResult Apply(CanvasResizePlan plan)
    {
        if (plan.Old != document.Size) throw new ArgumentException("The plan was made for another canvas size.", nameof(plan));
        if (!CanvasPlanner.IsAllowed(plan.New)) return new CanvasResizeResult(CanvasResizeStatus.InvalidSize);
        if (plan.IsNoOp) return new CanvasResizeResult(CanvasResizeStatus.NoChange);

        // 1. Decide the boards first: a refusal must leave the document untouched.
        var boards = new List<BoardMove>();
        foreach (Artboard board in document.Artboards.All)
        {
            PixelRect moved = plan.ToNew(board.Bounds);
            PixelRect clipped = moved.Intersect(plan.NewCanvas);
            bool active = document.Artboards.Of(board.Group) is not null;
            if (clipped.IsEmpty && active) return new CanvasResizeResult(CanvasResizeStatus.WouldEmptyArtboard);
            boards.Add(new BoardMove(board, board.Bounds, clipped.IsEmpty ? moved : clipped));
        }

        // 2. New surfaces for every layer and every mask.
        var swaps = new List<SurfaceSwap>();
        foreach (ILayerNode node in document.Tree.Nodes())
        {
            if (node is Layer layer) swaps.Add(new SurfaceSwap(layer, null, layer.Surface, Copy(layer.Surface, plan, isMask: false)));
            LayerMask? mask = node switch { Layer l => l.Mask, LayerGroup g => g.Mask, _ => null };
            if (mask is not null) swaps.Add(new SurfaceSwap(null, mask, mask.Surface, Copy(mask.Surface, plan, isMask: true)));
        }

        var command = new CanvasResizeCommand(document, plan, swaps, boards);
        command.Redo();                       // "has ALREADY been applied when pushed": Redo is the apply
        history.Push(command);
        return new CanvasResizeResult(CanvasResizeStatus.Done, plan.OffsetX, plan.OffsetY);
    }

    private ILayerSurface Copy(ILayerSurface old, CanvasResizePlan plan, bool isMask)
    {
        int width = plan.New.Width;
        int height = plan.New.Height;
        ILayerSurface fresh = factory.Create(width, height);
        if (isMask)
        {
            for (int y = 0; y < height; y += BandRows)
            {
                int rows = Math.Min(BandRows, height - y);
                fresh.WritePixels(new PixelRect(0, y, width, rows), LayerMask.SolidPixels(width, rows, MaskFill.RevealAll));
            }
        }

        PixelRect source = plan.KeptInOld;
        for (int y = 0; y < source.Height; y += BandRows)
        {
            var band = new PixelRect(source.X, source.Y + y, source.Width, Math.Min(BandRows, source.Height - y));
            fresh.WritePixels(plan.ToNew(band), old.ReadPixels(band));
        }

        return fresh;
    }
}

internal sealed record SurfaceSwap(Layer? Layer, LayerMask? Mask, ILayerSurface Before, ILayerSurface After)
{
    public void Set(ILayerSurface surface)
    {
        if (Layer is not null) Layer.Surface = surface;
        if (Mask is not null) Mask.Surface = surface;
    }
}

internal sealed record BoardMove(Artboard Board, PixelRect Before, PixelRect After);

/// <summary>
/// One undo step for a canvas size change (a Memento of the whole document geometry). Both sets of surfaces are kept, so Undo and Redo are
/// pointer swaps and are exact; objects that older history steps point to (the old surfaces) are back in place when those steps are undone.
/// </summary>
internal sealed class CanvasResizeCommand(PaintDocument document, CanvasResizePlan plan, IReadOnlyList<SurfaceSwap> swaps, IReadOnlyList<BoardMove> boards) : IHistoryCommand
{
    public string Name => $"Canvas size {plan.New.Width} × {plan.New.Height}";

    public long SizeInBytes => swaps.Sum(s => Resident(s.Before) + Resident(s.After));

    // dirty rectangle stays null: the whole picture changes

    public void Undo()
    {
        foreach (SurfaceSwap s in swaps) s.Set(s.Before);
        foreach (BoardMove b in boards) b.Board.Bounds = b.Before;
        Finish(plan.Old);
    }

    public void Redo()
    {
        foreach (SurfaceSwap s in swaps) s.Set(s.After);
        foreach (BoardMove b in boards) b.Board.Bounds = b.After;
        Finish(plan.New);
    }

    private void Finish(CanvasSize size)
    {
        document.ApplyCanvasSize(size);
        document.Tree.NotifyChanged();
        document.Artboards.NotifyChanged();
    }

    /// <summary>A tiled surface only owns its allocated tiles; counting width × height × 4 would make an empty 16384² layer look like 1 GiB and flush the whole history.</summary>
    private static long Resident(ILayerSurface surface) =>
        surface is TiledSurface tiled ? tiled.ResidentBytes : LayerTree.SurfaceBytes(surface);
}

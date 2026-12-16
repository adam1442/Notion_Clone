using PaintApp.Core.Canvas;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Artboards;

/// <summary>
/// Artboards that may lie OUTSIDE the current canvas (lesson 37). The rule is ours and small: before the normal <see cref="ArtboardEditor"/>
/// operation runs, the canvas GROWS just enough to contain the target rectangle (<see cref="CanvasResizer.EnsureContains"/>); both steps are
/// ONE undo step (<see cref="UndoStack.BeginGroup"/>). So the document is still a finite canvas and every old rule (clipping, export, file format)
/// still holds; "free" means the canvas follows the boards. This is NOT Photoshop's infinite canvas, see the lesson for the difference.
/// Callers that keep coordinates outside the document (vector shapes, mirror axis) must add <see cref="FreeBoardResult.OffsetX"/>/<see cref="FreeBoardResult.OffsetY"/>.
/// </summary>
public sealed class FreeArtboardEditor(PaintDocument document, UndoStack history, ILayerSurfaceFactory factory)
{
    private readonly CanvasResizer _resizer = new(document, history, factory);
    private readonly ArtboardEditor _boards = new(document, history, factory);

    public ArtboardEditor Boards => _boards;

    public CanvasResizer Resizer => _resizer;

    /// <summary>
    /// New board at <paramref name="bounds"/> (canvas coordinates, may be partly or completely outside; negative X/Y allowed).
    /// On success <see cref="FreeBoardResult.Board"/> has its final bounds (shifted when the canvas grew to the left/top). Null board = refused, nothing changed.
    /// </summary>
    public FreeBoardResult Add(PixelRect bounds, string? name = null, ArtboardBackground? background = null)
    {
        if (bounds.IsEmpty) return new FreeBoardResult(null, CanvasResizeStatus.InvalidSize);
        using UndoGroup group = history.BeginGroup("Add free artboard");
        CanvasResizeResult grown = _resizer.EnsureContains(bounds);
        if (!grown.Ok) return new FreeBoardResult(null, grown.Status);

        var shifted = new PixelRect(bounds.X + grown.OffsetX, bounds.Y + grown.OffsetY, bounds.Width, bounds.Height);
        Artboard? board = _boards.Add(shifted, name, background);
        if (board is null) return new FreeBoardResult(null, CanvasResizeStatus.InvalidSize);   // dispose rolls the growth back
        group.Commit();
        return new FreeBoardResult(board, grown.Status, grown.OffsetX, grown.OffsetY);
    }

    /// <summary>Moves a board by (dx, dy), growing the canvas first when the target sticks out. A refused move (locked board …) also takes the growth back.</summary>
    public FreeBoardResult Move(Artboard board, int dx, int dy, bool withContent = true)
    {
        if (board.Locked || (dx == 0 && dy == 0)) return new FreeBoardResult(null, CanvasResizeStatus.NoChange);
        var target = new PixelRect(board.Bounds.X + dx, board.Bounds.Y + dy, board.Bounds.Width, board.Bounds.Height);
        using UndoGroup group = history.BeginGroup("Move free artboard");
        CanvasResizeResult grown = _resizer.EnsureContains(target);
        if (!grown.Ok) return new FreeBoardResult(null, grown.Status);

        // the resizer already shifted the board's own rectangle by the offset, so (dx, dy) is still the right relative move
        if (!_boards.Move(board, dx, dy, withContent)) return new FreeBoardResult(null, CanvasResizeStatus.NoChange);
        group.Commit();
        return new FreeBoardResult(board, grown.Status, grown.OffsetX, grown.OffsetY);
    }

    /// <summary>Trims the canvas to the boards (+ margin): the way back after boards were removed or moved inwards.</summary>
    public CanvasResizeResult FitCanvasToBoards(int margin = 0) => _resizer.FitToArtboards(margin);
}

public readonly record struct FreeBoardResult(Artboard? Board, CanvasResizeStatus Status, int OffsetX = 0, int OffsetY = 0)
{
    public bool Ok => Board is not null;
}

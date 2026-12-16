using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Transforms;

/// <summary>The rectangle a transform changes, with its pixels before and after (premultiplied RGBA8, row 0 = TOP).</summary>
public sealed record TransformPatch(PixelRect Rect, byte[] Before, byte[] After);

/// <summary>
/// A transform session on one layer (our design). Begin = "lift": copy the selected pixels, each scaled by its selection coverage.
/// Matrix/Mode can change freely and <see cref="Render"/> is a pure preview (nothing is written). <see cref="Commit"/> writes once
/// and pushes ONE undo step; <see cref="Cancel"/> needs no cleanup because nothing was ever modified.
/// Per pixel at commit: remaining = before − lifted (the hole), result = transformed + remaining · (1 − transformed.alpha).
/// The transform is always applied to the ORIGINAL lifted pixels, never to a previous result, so scaling down and up does not accumulate blur.
/// </summary>
public sealed class LayerTransform
{
    private readonly ILayerSurface _layer;
    private readonly SurfaceRowOrder _order;
    private readonly SelectionMask? _selection;
    private readonly byte[] _lifted;

    private LayerTransform(ILayerSurface layer, SurfaceRowOrder order, SelectionMask? selection, PixelRect source, byte[] lifted)
    {
        _layer = layer;
        _order = order;
        _selection = selection;
        SourceRect = source;
        _lifted = lifted;
    }

    /// <summary>Canvas rectangle the lifted pixels came from.</summary>
    public PixelRect SourceRect { get; }

    /// <summary>Transform in canvas coordinates (pivot and move are canvas pixels).</summary>
    public Affine2 Matrix { get; set; } = Affine2.Identity;

    public ResampleMode Mode { get; set; } = ResampleMode.Bilinear;

    /// <summary>Lesson 41: when set, this warp (Distort, Perspective, Warp) is used INSTEAD of <see cref="Matrix"/>. Null = the affine path of lessons 21b/29.</summary>
    public IPixelWarp? Warp { get; set; }

    /// <summary>Source-pixel space (origin = top-left of the lifted patch) to canvas space.</summary>
    public Affine2 ToCanvas => Affine2.Translation(SourceRect.X, SourceRect.Y).Then(Matrix);

    /// <summary>Null when there is nothing to transform (an empty selection).</summary>
    /// <param name="region">Optional (lesson 32b): lift only this part of the canvas, e.g. <see cref="ContentBounds"/>. Pixels outside it stay where they are.</param>
    public static LayerTransform? Begin(ILayerSurface layer, SurfaceRowOrder order, SelectionMask? selection, PixelRect? region = null)
    {
        var canvas = new PixelRect(0, 0, layer.Width, layer.Height);
        PixelRect source = selection is null ? canvas : selection.Bounds.Intersect(canvas);
        if (region is { } r) source = source.Intersect(r);
        if (source.IsEmpty) return null;

        byte[] pixels = PixelRows.Convert(layer.ReadPixels(source), source.Width, source.Height, order);
        var lifted = new byte[pixels.Length];
        for (int row = 0; row < source.Height; row++)
        {
            for (int col = 0; col < source.Width; col++)
            {
                byte coverage = selection is null ? (byte)255 : selection[source.X + col, source.Y + row];
                int i = (row * source.Width + col) * 4;
                for (int c = 0; c < 4; c++) lifted[i + c] = SelectionMask.Mul(pixels[i + c], coverage);
            }
        }
        return new LayerTransform(layer, order, selection, source, lifted);
    }

    /// <summary>Where the result can touch the canvas (the transformed lifted rectangle, clipped).</summary>
    public PixelRect Footprint
    {
        get
        {
            var canvas = new PixelRect(0, 0, _layer.Width, _layer.Height);
            if (Warp is { } warp)
                return warp.CanRender(SourceRect.Width, SourceRect.Height) ? warp.Footprint(SourceRect.Width, SourceRect.Height, Mode, canvas) : PixelRect.Empty;
            return Matrix.TryInvert(out _)
                ? Resampler.Footprint(SourceRect.Width, SourceRect.Height, ToCanvas, Mode, canvas)
                : PixelRect.Empty;
        }
    }

    /// <summary>The patch the commit would write; null when the matrix is singular or does not change anything.</summary>
    public TransformPatch? Render()
    {
        if (Warp is { } warp)
        {
            if (warp.IsIdentity || !warp.CanRender(SourceRect.Width, SourceRect.Height)) return null;
        }
        else if (Matrix.IsIdentity || !Matrix.IsFinite || !Matrix.TryInvert(out _)) return null;

        PixelRect footprint = Footprint;
        PixelRect rect = SourceRect.Union(footprint);
        byte[] before = PixelRows.Convert(_layer.ReadPixels(rect), rect.Width, rect.Height, _order);
        byte[] after = (byte[])before.Clone();

        // 1. cut the hole: remaining = before − lifted
        for (int row = 0; row < SourceRect.Height; row++)
        {
            int target = ((SourceRect.Y - rect.Y + row) * rect.Width + (SourceRect.X - rect.X)) * 4;
            int from = row * SourceRect.Width * 4;
            for (int i = 0; i < SourceRect.Width * 4; i++)
                after[target + i] = (byte)Math.Max(0, after[target + i] - _lifted[from + i]);
        }

        // 2. put the transformed pixels over what remains
        if (!footprint.IsEmpty)
        {
            byte[] moved = Warp is { } w
                ? w.Resample(_lifted, SourceRect.Width, SourceRect.Height, 4, Mode, footprint)
                : Resampler.Resample(_lifted, SourceRect.Width, SourceRect.Height, 4, ToCanvas, Mode, footprint);
            for (int row = 0; row < footprint.Height; row++)
            {
                for (int col = 0; col < footprint.Width; col++)
                {
                    int m = (row * footprint.Width + col) * 4;
                    int a = ((footprint.Y - rect.Y + row) * rect.Width + (footprint.X - rect.X + col)) * 4;
                    byte inverseAlpha = (byte)(255 - moved[m + 3]);
                    for (int c = 0; c < 4; c++)
                        after[a + c] = (byte)Math.Min(255, moved[m + c] + SelectionMask.Mul(after[a + c], inverseAlpha));
                }
            }
        }
        return new TransformPatch(rect, before, after);
    }

    /// <summary>
    /// Writes the result and pushes one undo step that also covers the selection (when there is one, it is transformed with the
    /// content). Returns false and changes nothing for an identity or singular matrix.
    /// </summary>
    public bool Commit(UndoStack history, SelectionState? selectionState = null, string name = "Transform")
    {
        TransformPatch? patch = Render();
        if (patch is null) return false;

        SelectionMask? previousMask = selectionState?.Current;
        SelectionMask? nextMask = previousMask is null ? null
            : Warp is { } warp ? SelectionTransform.Apply(previousMask, warp, Mode)
            : SelectionTransform.Apply(previousMask, Matrix, Mode);

        byte[] beforeInOrder = PixelRows.Convert(patch.Before, patch.Rect.Width, patch.Rect.Height, _order);
        byte[] afterInOrder = PixelRows.Convert(patch.After, patch.Rect.Width, patch.Rect.Height, _order);
        _layer.WritePixels(patch.Rect, afterInOrder);

        var command = new TransformCommand(name, _layer, patch.Rect, beforeInOrder, afterInOrder, selectionState, previousMask, nextMask);
        selectionState?.Restore(nextMask);
        history.Push(command);
        return true;
    }

    /// <summary>Abandons the session. Nothing was modified, so there is nothing to undo; the method exists to make the intent explicit.</summary>
    public void Cancel() { }
}

/// <summary>Pixels and selection change together, so one Ctrl+Z restores both.</summary>
public sealed class TransformCommand(
    string name, IPixelSurface surface, PixelRect rect, byte[] before, byte[] after,
    SelectionState? selectionState, SelectionMask? maskBefore, SelectionMask? maskAfter) : IHistoryCommand
{
    public string Name => name;

    public long SizeInBytes => before.LongLength + after.LongLength + (maskBefore?.SizeInBytes ?? 0) + (maskAfter?.SizeInBytes ?? 0);

    public void Undo()
    {
        surface.WritePixels(rect, before);
        selectionState?.Restore(maskBefore);
    }

    public void Redo()
    {
        surface.WritePixels(rect, after);
        selectionState?.Restore(maskAfter);
    }
}

using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Transforms;

/// <summary>
/// Shows a running transform ON the layer and takes it back exactly (lesson 32b, our design). The brush runner of lesson 26 does the
/// same: write a preview, remember the original, restore it before the next preview.
///
/// The one rule that matters: <see cref="LayerTransform.Render"/> reads the layer as "before". If a preview is still on the layer it
/// would be read as if it were the original and every move would leave a ghost behind. So <see cref="Update"/> always restores FIRST,
/// renders SECOND, and keeps the pure "before" of the new render as the next original.
/// </summary>
internal sealed class TransformPreview(ILayerSurface layer, SurfaceRowOrder order)
{
    private byte[]? _original;       // surface row order, exactly what ReadPixels returned before the preview
    private PixelRect _shown = PixelRect.Empty;

    public PixelRect Shown => _shown;

    /// <summary>Puts the original pixels back. Returns the rectangle that changed (empty when nothing was shown).</summary>
    public PixelRect Restore()
    {
        if (_shown.IsEmpty || _original is null) return PixelRect.Empty;
        layer.WritePixels(_shown, _original);
        PixelRect rect = _shown;
        _shown = PixelRect.Empty;
        _original = null;
        return rect;
    }

    /// <summary>Restore, render the transform's current matrix, show it. Returns the union of everything that changed on the layer.</summary>
    public PixelRect Update(LayerTransform transform)
    {
        PixelRect dirty = Restore();
        TransformPatch? patch = transform.Render();
        if (patch is null) return dirty;

        _original = PixelRows.Convert(patch.Before, patch.Rect.Width, patch.Rect.Height, order);
        layer.WritePixels(patch.Rect, PixelRows.Convert(patch.After, patch.Rect.Width, patch.Rect.Height, order));
        _shown = patch.Rect;
        return dirty.Union(patch.Rect);
    }
}

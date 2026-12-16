using PaintApp.Core.Geometry;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Transforms;

/// <summary>Moves, scales or rotates a selection (our design): the coverage bytes are resampled like a 1-channel image.</summary>
public static class SelectionTransform
{
    /// <summary>
    /// A new mask of the same canvas size. <paramref name="matrix"/> is in CANVAS coordinates (the same space as the pivot of
    /// <see cref="Affine2.Compose"/>). Parts that leave the canvas are lost. An empty mask is returned unchanged.
    /// With Bilinear a hard edge becomes a one-pixel soft edge; with Nearest it stays binary (and jagged when rotated).
    /// </summary>
    public static SelectionMask Apply(SelectionMask mask, Affine2 matrix, ResampleMode mode)
    {
        if (!matrix.TryInvert(out _)) throw new ArgumentException("The transform is singular.", nameof(matrix));

        PixelRect bounds = mask.Bounds;
        if (bounds.IsEmpty) return mask;

        var canvas = new PixelRect(0, 0, mask.Width, mask.Height);
        Affine2 forward = Affine2.Translation(bounds.X, bounds.Y).Then(matrix);
        PixelRect footprint = Resampler.Footprint(bounds.Width, bounds.Height, forward, mode, canvas);
        if (footprint.IsEmpty) return SelectionMask.Empty(mask.Width, mask.Height);

        byte[] part = Resampler.Resample(mask.Crop(bounds), bounds.Width, bounds.Height, 1, forward, mode, footprint);
        var full = new byte[checked(mask.Width * mask.Height)];
        for (int row = 0; row < footprint.Height; row++)
            Array.Copy(part, row * footprint.Width, full, (footprint.Y + row) * mask.Width + footprint.X, footprint.Width);
        return new SelectionMask(mask.Width, mask.Height, full);
    }

    /// <summary>
    /// Lesson 41: the same for a non-affine warp. The warp's source space is the patch of the mask's <see cref="SelectionMask.Bounds"/>
    /// (origin = its top-left), exactly the patch <see cref="LayerTransform"/> lifted, so pixels and selection stay glued together.
    /// </summary>
    public static SelectionMask Apply(SelectionMask mask, IPixelWarp warp, ResampleMode mode)
    {
        PixelRect bounds = mask.Bounds;
        if (bounds.IsEmpty) return mask;
        if (!warp.CanRender(bounds.Width, bounds.Height)) throw new ArgumentException("The warp cannot be drawn.", nameof(warp));

        var canvas = new PixelRect(0, 0, mask.Width, mask.Height);
        PixelRect footprint = warp.Footprint(bounds.Width, bounds.Height, mode, canvas);
        if (footprint.IsEmpty) return SelectionMask.Empty(mask.Width, mask.Height);

        byte[] part = warp.Resample(mask.Crop(bounds), bounds.Width, bounds.Height, 1, mode, footprint);
        var full = new byte[checked(mask.Width * mask.Height)];
        for (int row = 0; row < footprint.Height; row++)
            Array.Copy(part, row * footprint.Width, full, (footprint.Y + row) * mask.Width + footprint.X, footprint.Width);
        return new SelectionMask(mask.Width, mask.Height, full);
    }
}

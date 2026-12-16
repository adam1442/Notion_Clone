using PaintApp.Core.Geometry;

namespace PaintApp.Core.Transforms;

/// <summary>
/// A non-affine way to move a lifted patch (lesson 41, our design). <see cref="LayerTransform"/> asks it three questions: "does it change
/// anything?", "which canvas rectangle can it touch?" and "give me the pixels of that rectangle". Source coordinates are PATCH-LOCAL
/// (origin = top-left of the lifted pixels); destination coordinates are CANVAS pixels. A new kind of warp is a new class — the
/// transform session, the undo step and the selection code do not change.
/// </summary>
public interface IPixelWarp
{
    /// <summary>True when the result would equal the original, so a commit writes nothing and pushes no undo step.</summary>
    bool IsIdentity { get; }

    /// <summary>False when the warp cannot be drawn for a patch of this size (a pole inside the box, a non-finite number).</summary>
    bool CanRender(int sourceWidth, int sourceHeight);

    PixelRect Footprint(int sourceWidth, int sourceHeight, ResampleMode mode, PixelRect clip);

    /// <summary>Premultiplied RGBA8 (4 channels) or a coverage mask (1 channel), row 0 = top, exactly <paramref name="destination"/> in size.</summary>
    byte[] Resample(ReadOnlySpan<byte> source, int sourceWidth, int sourceHeight, int channels, ResampleMode mode, PixelRect destination);
}

/// <summary>
/// Inverse mapping through a <see cref="Homography"/>: for every DESTINATION pixel center, "which source point lands here?".
/// Points whose inverse w is not positive are behind the horizon and stay transparent, so no mirrored ghost appears.
/// Design note: there is no mip-map, so shrinking a lot (a far edge of a strong perspective) aliases. Debt, see HANDOFF.
/// </summary>
public static class ProjectiveResampler
{
    public static byte[] Resample(
        ReadOnlySpan<byte> source, int sourceWidth, int sourceHeight, int channels,
        Homography forward, ResampleMode mode, PixelRect destination)
    {
        if (channels is not (1 or 4)) throw new ArgumentOutOfRangeException(nameof(channels), "Only 1 (mask) or 4 (RGBA) channels are supported.");
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(sourceWidth);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(sourceHeight);
        if (source.Length != checked(sourceWidth * sourceHeight * channels))
            throw new ArgumentException("The source length does not match width, height and channels.", nameof(source));
        if (!forward.TryInvert(out Homography back))
            throw new ArgumentException("The transform is singular.", nameof(forward));
        if (destination.IsEmpty) return [];

        var result = new byte[checked(destination.Width * destination.Height * channels)];
        for (int row = 0; row < destination.Height; row++)
        {
            double py = destination.Y + row + 0.5;
            for (int col = 0; col < destination.Width; col++)
            {
                double px = destination.X + col + 0.5;
                if (!back.TryApply(px, py, out double u, out double v)) continue;   // behind the horizon: transparent
                int o = (row * destination.Width + col) * channels;
                Resampler.SampleAt(source, sourceWidth, sourceHeight, channels, u, v, mode, result.AsSpan(o, channels));
            }
        }

        return result;
    }

    /// <summary>The integer bounds of the four mapped corners (grown by 1 for Bilinear), clipped. Empty when a corner is behind the horizon.</summary>
    public static PixelRect Footprint(int sourceWidth, int sourceHeight, Homography forward, ResampleMode mode, PixelRect clip)
    {
        (double X, double Y)[] corners = [(0, 0), (sourceWidth, 0), (sourceWidth, sourceHeight), (0, sourceHeight)];
        double l = double.MaxValue, t = double.MaxValue, r = double.MinValue, b = double.MinValue;
        foreach ((double cx, double cy) in corners)
        {
            if (!forward.TryApply(cx, cy, out double x, out double y) || !double.IsFinite(x + y)) return PixelRect.Empty;
            l = Math.Min(l, x); r = Math.Max(r, x); t = Math.Min(t, y); b = Math.Max(b, y);
        }

        const double Limit = 1_000_000;
        PixelRect rect = PixelRect.FromBounds(
            (float)Math.Clamp(l, -Limit, Limit), (float)Math.Clamp(t, -Limit, Limit),
            (float)Math.Clamp(r, -Limit, Limit), (float)Math.Clamp(b, -Limit, Limit));
        if (mode == ResampleMode.Bilinear) rect = rect.Inflate(1);
        return rect.Intersect(clip);
    }
}

/// <summary>Distort and Perspective: the lifted patch mapped through one homography (source-local → canvas).</summary>
public sealed class ProjectiveWarp(Homography sourceToCanvas, bool isIdentity) : IPixelWarp
{
    public Homography Matrix { get; } = sourceToCanvas;

    public bool IsIdentity { get; } = isIdentity;

    public bool CanRender(int sourceWidth, int sourceHeight)
    {
        if (!Matrix.TryInvert(out _)) return false;
        (double X, double Y)[] corners = [(0, 0), (sourceWidth, 0), (sourceWidth, sourceHeight), (0, sourceHeight)];
        foreach ((double x, double y) in corners)
        {
            if (!(Matrix.W(x, y) > Homography.MinW)) return false;
        }

        return true;
    }

    public PixelRect Footprint(int sourceWidth, int sourceHeight, ResampleMode mode, PixelRect clip) =>
        ProjectiveResampler.Footprint(sourceWidth, sourceHeight, Matrix, mode, clip);

    public byte[] Resample(ReadOnlySpan<byte> source, int sourceWidth, int sourceHeight, int channels, ResampleMode mode, PixelRect destination) =>
        ProjectiveResampler.Resample(source, sourceWidth, sourceHeight, channels, Matrix, mode, destination);
}

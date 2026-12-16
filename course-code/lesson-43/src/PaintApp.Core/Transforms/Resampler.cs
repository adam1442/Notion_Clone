using PaintApp.Core.Geometry;

namespace PaintApp.Core.Transforms;

public enum ResampleMode
{
    /// <summary>The nearest source pixel. Exact for 90° steps and integer moves; jagged edges otherwise.</summary>
    Nearest,

    /// <summary>Weighted mean of the 4 nearest source pixels. Smooth; outside the source counts as transparent, so edges fade by half a pixel.</summary>
    Bilinear,
}

/// <summary>
/// Inverse-mapping resampler (our design). For every DESTINATION pixel it asks "which point of the source lands here?",
/// so every destination pixel gets exactly one value (forward mapping leaves holes when scaling up).
///
/// Coordinates: pixel (i, j) covers [i, i+1] × [j, j+1] and its center is (i+0.5, j+0.5). The forward transform maps
/// SOURCE space to DESTINATION space; the destination rectangle is given in destination coordinates.
/// Data: 1 channel (selection mask) or 4 channels (premultiplied RGBA8), row 0 = top, no padding.
/// Interpolating PREMULTIPLIED values is correct; interpolating straight color would bleed the color of transparent pixels.
/// </summary>
public static class Resampler
{
    public static byte[] Resample(
        ReadOnlySpan<byte> source, int sourceWidth, int sourceHeight, int channels,
        Affine2 forward, ResampleMode mode, PixelRect destination)
    {
        if (channels is not (1 or 4)) throw new ArgumentOutOfRangeException(nameof(channels), "Only 1 (mask) or 4 (RGBA) channels are supported.");
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(sourceWidth);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(sourceHeight);
        if (source.Length != checked(sourceWidth * sourceHeight * channels))
            throw new ArgumentException("The source length does not match width, height and channels.", nameof(source));
        if (!forward.TryInvert(out Affine2 back))
            throw new ArgumentException("The transform is singular.", nameof(forward));
        if (destination.IsEmpty) return [];

        var result = new byte[checked(destination.Width * destination.Height * channels)];
        for (int row = 0; row < destination.Height; row++)
        {
            double py = destination.Y + row + 0.5;
            for (int col = 0; col < destination.Width; col++)
            {
                double px = destination.X + col + 0.5;
                double u = back.A * px + back.C * py + back.E;   // source coordinates of this destination center
                double v = back.B * px + back.D * py + back.F;
                int o = (row * destination.Width + col) * channels;

                if (mode == ResampleMode.Nearest)
                    SampleNearest(source, sourceWidth, sourceHeight, channels, u, v, result.AsSpan(o, channels));
                else
                    SampleBilinear(source, sourceWidth, sourceHeight, channels, u, v, result.AsSpan(o, channels));
            }
        }
        return result;
    }

    /// <summary>
    /// Lesson 41: ONE destination sample at source position (u, v) (pixel-center convention), shared by every resampler (affine, projective, mesh).
    /// <paramref name="into"/> must be zeroed; it stays zero where the position is outside the source.
    /// </summary>
    internal static void SampleAt(ReadOnlySpan<byte> src, int w, int h, int channels, double u, double v, ResampleMode mode, Span<byte> into)
    {
        if (mode == ResampleMode.Nearest) SampleNearest(src, w, h, channels, u, v, into);
        else SampleBilinear(src, w, h, channels, u, v, into);
    }

    private static void SampleNearest(ReadOnlySpan<byte> src, int w, int h, int channels, double u, double v, Span<byte> into)
    {
        int x = (int)Math.Floor(u);
        int y = (int)Math.Floor(v);
        if ((uint)x >= (uint)w || (uint)y >= (uint)h) return;   // outside = transparent (zeros)
        src.Slice((y * w + x) * channels, channels).CopyTo(into);
    }

    private static void SampleBilinear(ReadOnlySpan<byte> src, int w, int h, int channels, double u, double v, Span<byte> into)
    {
        // Sample positions are pixel CENTERS, so shift by half a pixel before splitting into integer and fraction.
        double fu = u - 0.5, fv = v - 0.5;
        double x0f = Math.Floor(fu), y0f = Math.Floor(fv);
        if (x0f < -1 || y0f < -1 || x0f >= w || y0f >= h) return;   // all four neighbors are outside

        int x0 = (int)x0f, y0 = (int)y0f;
        double tx = fu - x0f, ty = fv - y0f;
        double w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;

        for (int c = 0; c < channels; c++)
        {
            double sum = w00 * Fetch(src, w, h, channels, x0, y0, c)
                       + w10 * Fetch(src, w, h, channels, x0 + 1, y0, c)
                       + w01 * Fetch(src, w, h, channels, x0, y0 + 1, c)
                       + w11 * Fetch(src, w, h, channels, x0 + 1, y0 + 1, c);
            into[c] = (byte)Math.Clamp((int)(sum + 0.5), 0, 255);
        }
    }

    private static int Fetch(ReadOnlySpan<byte> src, int w, int h, int channels, int x, int y, int c) =>
        (uint)x < (uint)w && (uint)y < (uint)h ? src[(y * w + x) * channels + c] : 0;

    /// <summary>
    /// The destination rectangle that can receive any non-zero pixel: the integer bounds of the transformed source rectangle,
    /// grown by one pixel for Bilinear (its edge fade reaches half a pixel outside), clipped to <paramref name="clip"/>.
    /// </summary>
    public static PixelRect Footprint(int sourceWidth, int sourceHeight, Affine2 forward, ResampleMode mode, PixelRect clip)
    {
        (double l, double t, double r, double b) = forward.TransformedBounds(sourceWidth, sourceHeight);
        if (!double.IsFinite(l + t + r + b)) return PixelRect.Empty;

        // Keep the doubles inside the int range before converting (a runaway matrix must not overflow).
        const double Limit = 1_000_000;
        PixelRect rect = PixelRect.FromBounds(
            (float)Math.Clamp(l, -Limit, Limit), (float)Math.Clamp(t, -Limit, Limit),
            (float)Math.Clamp(r, -Limit, Limit), (float)Math.Clamp(b, -Limit, Limit));
        if (mode == ResampleMode.Bilinear) rect = rect.Inflate(1);
        return rect.Intersect(clip);
    }
}

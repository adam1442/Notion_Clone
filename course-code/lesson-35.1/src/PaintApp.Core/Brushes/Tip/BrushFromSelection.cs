using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Brushes.Tip;

/// <summary>Where the ink amount of the new tip comes from.</summary>
public enum TipSource
{
    /// <summary>Photoshop-like (Adobe: color is converted to grayscale): ink = 1 - luminance of the pixel over white. Black = opaque, white or transparent = no ink.</summary>
    LayerLuminance,

    /// <summary>Ink = alpha of the layer pixel. Good for stamps drawn on a transparent layer.</summary>
    LayerAlpha,

    /// <summary>Ink = 1 everywhere: the tip is the selection shape itself (soft edges come from Feather).</summary>
    SelectionShape,
}

/// <param name="MaxSize">Largest side of the tip in pixels; bigger captures are box-filtered down (never scaled up).</param>
/// <param name="TrimToInk">Crop away the fully transparent margin around the ink (moves the tip center to the ink center).</param>
/// <param name="Invert">Ink = 1 - ink before the selection coverage is applied (for light motifs on a dark background).</param>
public sealed record TipFromSelectionOptions(
    TipSource Source = TipSource.LayerLuminance,
    int MaxSize = 1024,
    bool TrimToInk = false,
    bool Invert = false);

public sealed record TipFromSelectionResult(TipMask? Tip, string? Error)
{
    public bool Succeeded => Tip is not null;
}

/// <summary>Builds a <see cref="TipMask"/> from a selection and a layer (lesson 21). Pure CPU, no UI, no GPU.</summary>
public static class BrushFromSelection
{
    public const int MinMaxSize = 8;
    public const int AbsoluteMaxSize = 4096;

    /// <param name="selection">null = the whole layer.</param>
    /// <param name="order">Row order of <paramref name="layer"/>.ReadPixels.</param>
    public static TipFromSelectionResult Create(
        SelectionMask? selection, ILayerSurface layer, SurfaceRowOrder order, TipFromSelectionOptions options)
    {
        int maxSize = Math.Clamp(options.MaxSize, MinMaxSize, AbsoluteMaxSize);
        if (selection is not null && (selection.Width != layer.Width || selection.Height != layer.Height))
            return new TipFromSelectionResult(null, "اندازه‌ی انتخاب با لایه یکی نیست.");

        PixelRect bounds = selection is null ? new PixelRect(0, 0, layer.Width, layer.Height) : selection.Bounds;
        if (bounds.IsEmpty) return new TipFromSelectionResult(null, "انتخاب خالی است.");

        byte[] rgba = PixelRows.Convert(layer.ReadPixels(bounds), bounds.Width, bounds.Height, order); // now row 0 = top
        var alpha = new byte[bounds.Width * bounds.Height];
        for (int y = 0; y < bounds.Height; y++)
        {
            for (int x = 0; x < bounds.Width; x++)
            {
                int i = y * bounds.Width + x;
                float ink = Ink(options.Source, rgba, i * 4);
                if (options.Invert) ink = 1f - ink;
                float coverage = selection is null ? 1f : selection[bounds.X + x, bounds.Y + y] / 255f;
                alpha[i] = (byte)MathF.Round(Math.Clamp(ink * coverage, 0f, 1f) * 255f);
            }
        }

        int width = bounds.Width;
        int height = bounds.Height;
        PixelRect ink2 = InkBounds(alpha, width, height);
        if (ink2.IsEmpty) return new TipFromSelectionResult(null, "نوک خالی است: همه‌ی پیکسل‌های انتخاب‌شده بدون جوهرند (سفید یا شفاف).");
        if (options.TrimToInk && ink2 != new PixelRect(0, 0, width, height))
        {
            alpha = Crop(alpha, width, ink2);
            width = ink2.Width;
            height = ink2.Height;
        }

        // The engine maps a tip image onto the square [-1, 1]²: a non-square picture would be stretched. Pad it to a square.
        int side = Math.Max(width, height);
        alpha = PadToSquare(alpha, width, height, side);

        if (side > maxSize)
        {
            alpha = BoxDownscale(alpha, side, side, maxSize, maxSize);
            side = maxSize;
        }
        return new TipFromSelectionResult(new TipMask(side, side, alpha), null);
    }

    /// <summary>Makes <paramref name="brush"/> use the tip. matchSize = diameter equals the tip's pixel size, so one stamp reproduces the capture 1:1.</summary>
    public static void Apply(BrushSettings brush, TipMask tip, bool matchSize = true)
    {
        TipShape shape = brush.Get<TipShape>();
        shape.Kind = TipKind.Image;
        shape.Image = tip;
        if (matchSize) brush.Diameter = tip.Width;
    }

    private static float Ink(TipSource source, byte[] rgba, int i)
    {
        float a = rgba[i + 3] / 255f;
        switch (source)
        {
            case TipSource.SelectionShape:
                return 1f;
            case TipSource.LayerAlpha:
                return a;
            default:
                // premultiplied color over a white page: c + (1 - a); then Rec.709 weights on the stored (sRGB-encoded) values
                float r = rgba[i] / 255f + (1f - a);
                float g = rgba[i + 1] / 255f + (1f - a);
                float b = rgba[i + 2] / 255f + (1f - a);
                float luminance = 0.2126f * r + 0.7152f * g + 0.0722f * b;
                return 1f - Math.Clamp(luminance, 0f, 1f);
        }
    }

    private static PixelRect InkBounds(byte[] alpha, int width, int height)
    {
        int minX = width, minY = height, maxX = -1, maxY = -1;
        for (int y = 0; y < height; y++)
        {
            for (int x = 0; x < width; x++)
            {
                if (alpha[y * width + x] == 0) continue;
                minX = Math.Min(minX, x);
                maxX = Math.Max(maxX, x);
                minY = Math.Min(minY, y);
                maxY = y;
            }
        }
        return maxX < 0 ? PixelRect.Empty : new PixelRect(minX, minY, maxX - minX + 1, maxY - minY + 1);
    }

    private static byte[] Crop(byte[] src, int width, PixelRect rect)
    {
        var result = new byte[rect.Width * rect.Height];
        for (int y = 0; y < rect.Height; y++)
            Array.Copy(src, (rect.Y + y) * width + rect.X, result, y * rect.Width, rect.Width);
        return result;
    }

    private static byte[] PadToSquare(byte[] src, int width, int height, int side)
    {
        if (width == side && height == side) return src;
        var result = new byte[side * side];
        int offsetX = (side - width) / 2;
        int offsetY = (side - height) / 2;
        for (int y = 0; y < height; y++)
            Array.Copy(src, y * width, result, (offsetY + y) * side + offsetX, width);
        return result;
    }

    /// <summary>Area-average (box) resampling with fractional weights. Preserves the mean; intended for shrinking.</summary>
    public static byte[] BoxDownscale(ReadOnlySpan<byte> src, int srcWidth, int srcHeight, int dstWidth, int dstHeight)
    {
        double stepX = (double)srcWidth / dstWidth;
        double stepY = (double)srcHeight / dstHeight;
        var result = new byte[dstWidth * dstHeight];
        for (int dy = 0; dy < dstHeight; dy++)
        {
            double y0 = dy * stepY, y1 = y0 + stepY;
            for (int dx = 0; dx < dstWidth; dx++)
            {
                double x0 = dx * stepX, x1 = x0 + stepX;
                double sum = 0;
                for (int sy = (int)Math.Floor(y0); sy < Math.Min(srcHeight, (int)Math.Ceiling(y1)); sy++)
                {
                    double wy = Math.Min(y1, sy + 1) - Math.Max(y0, sy);
                    for (int sx = (int)Math.Floor(x0); sx < Math.Min(srcWidth, (int)Math.Ceiling(x1)); sx++)
                    {
                        double wx = Math.Min(x1, sx + 1) - Math.Max(x0, sx);
                        sum += src[sy * srcWidth + sx] * wx * wy;
                    }
                }
                result[dy * dstWidth + dx] = (byte)Math.Round(sum / (stepX * stepY));
            }
        }
        return result;
    }
}

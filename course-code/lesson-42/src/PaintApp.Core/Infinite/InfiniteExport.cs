using PaintApp.Core.Export;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Infinite;

/// <summary>Which rectangle of the infinite plane an export covers.</summary>
public enum ExportArea
{
    /// <summary>The tight bounds of everything painted (alpha &gt; 0). Empty plane ⇒ nothing to export.</summary>
    Content,

    /// <summary>The user's frame (the "page"), if one is set; transparent where nothing was painted.</summary>
    Frame,

    /// <summary>The union of both: the frame, enlarged to include paint that lies outside it.</summary>
    ContentAndFrame,
}

/// <summary>
/// Lesson 36: turns a rectangle of the infinite plane into pixels or a PNG. Storage is premultiplied; PNG stores straight (non-premultiplied)
/// colour, so each pixel is un-premultiplied: c' = round(c × 255 / a), clamped to 255, and a = 0 gives (0, 0, 0, 0).
/// Un-premultiplying is lossy for very small alpha (a = 1 can only encode 2 distinct colours per channel); that loss already happened when
/// the pixel was stored as 8-bit premultiplied.
/// </summary>
public static class InfiniteExport
{
    /// <summary>A PNG this large would not fit in memory on a 32-bit address space and is almost certainly a mistake: 2^26 pixels.</summary>
    public const long MaxPixels = 1L << 26;

    public static PixelRect AreaOf(InfiniteSurface surface, PixelRect? frame, ExportArea area) => area switch
    {
        ExportArea.Content => surface.ContentBounds(),
        ExportArea.Frame => frame ?? PixelRect.Empty,
        ExportArea.ContentAndFrame => surface.ContentBounds().Union(frame ?? PixelRect.Empty),
        _ => throw new ArgumentOutOfRangeException(nameof(area)),
    };

    public static byte[] StraightRgba(InfiniteSurface surface, PixelRect rect)
    {
        byte[] data = surface.ReadPixels(rect);
        for (int i = 0; i < data.Length; i += 4)
        {
            int a = data[i + 3];
            if (a == 0 || a == 255)
            {
                if (a == 0) data[i] = data[i + 1] = data[i + 2] = 0;
                continue;
            }

            data[i] = Unpremultiply(data[i], a);
            data[i + 1] = Unpremultiply(data[i + 1], a);
            data[i + 2] = Unpremultiply(data[i + 2], a);
        }

        return data;
    }

    private static byte Unpremultiply(int c, int a) => (byte)Math.Min(255, (c * 255 + a / 2) / a);

    /// <summary>PNG bytes of <paramref name="rect"/>, or <c>null</c> when the rectangle is empty.</summary>
    public static byte[]? Png(InfiniteSurface surface, PixelRect rect)
    {
        if (rect.IsEmpty) return null;
        if ((long)rect.Width * rect.Height > MaxPixels) throw new InvalidOperationException($"The export area {rect.Width}×{rect.Height} is larger than {MaxPixels} pixels.");
        return PngEncoder.Encode(rect.Width, rect.Height, StraightRgba(surface, rect));
    }
}

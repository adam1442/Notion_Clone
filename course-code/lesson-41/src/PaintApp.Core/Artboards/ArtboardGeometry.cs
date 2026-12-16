using PaintApp.Core.Geometry;

namespace PaintApp.Core.Artboards;

/// <summary>
/// Pure geometry helpers (no document, no UI), so they are easy to test. Everything here is OUR design; Adobe documents the features
/// (auto-nesting, arranging) but not the exact rules.
/// </summary>
public static class ArtboardGeometry
{
    /// <summary>
    /// Arranges rectangles left to right in rows. Sizes are kept; only positions change. A rectangle starts a new row when it would
    /// pass <paramref name="wrapWidth"/> (the first one of a row never wraps, so an over-wide board still gets a place).
    /// Row height = the tallest board of that row. <paramref name="gap"/> separates boards horizontally and rows vertically.
    /// </summary>
    public static PixelRect[] Row(IReadOnlyList<PixelRect> sizes, int originX, int originY, int gap, int wrapWidth)
    {
        if (gap < 0) throw new ArgumentOutOfRangeException(nameof(gap));
        var result = new PixelRect[sizes.Count];
        int x = originX;
        int y = originY;
        int rowHeight = 0;
        for (int i = 0; i < sizes.Count; i++)
        {
            int w = sizes[i].Width;
            int h = sizes[i].Height;
            if (x > originX && x + w > originX + wrapWidth)
            {
                x = originX;
                y += rowHeight + gap;
                rowHeight = 0;
            }

            result[i] = new PixelRect(x, y, w, h);
            x += w + gap;
            rowHeight = Math.Max(rowHeight, h);
        }

        return result;
    }

    /// <summary>
    /// Which board takes content that lands at <paramref name="content"/>? Our rule: the topmost board whose bounds contain the content's
    /// CENTER (integer division). <paramref name="topToBottom"/> must be ordered from the top. Null = the content belongs to no board
    /// (and, like Photoshop's content outside every artboard, is not clipped).
    /// </summary>
    public static T? OwnerFor<T>(IEnumerable<T> topToBottom, Func<T, PixelRect> bounds, PixelRect content) where T : class
    {
        int cx = content.X + content.Width / 2;
        int cy = content.Y + content.Height / 2;
        foreach (T item in topToBottom)
        {
            PixelRect r = bounds(item);
            if (cx >= r.X && cx < r.Right && cy >= r.Y && cy < r.Bottom) return item;
        }

        return null;
    }

    /// <summary>Moves <paramref name="rect"/> by (dx, dy) but never outside the canvas; returns the shift that is really possible.</summary>
    public static (int Dx, int Dy) ClampShift(PixelRect rect, int dx, int dy, int canvasWidth, int canvasHeight)
    {
        int clampedX = Math.Clamp(dx, -rect.X, canvasWidth - rect.Right);
        int clampedY = Math.Clamp(dy, -rect.Y, canvasHeight - rect.Bottom);
        return (clampedX, clampedY);
    }
}

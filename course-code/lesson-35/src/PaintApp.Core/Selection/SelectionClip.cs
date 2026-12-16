using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Selection;

/// <summary>
/// Restricts an edit to the selection (our design). The edit is computed as usual into an "after" patch; the final patch is
/// lerp(before, after, coverage) per pixel. Premultiplied colors can be lerped directly. No selection (null) = everything is editable.
/// Working on whole patches keeps the engine, the commit formula and the undo command unchanged.
/// </summary>
public static class SelectionClip
{
    /// <summary>The part of <paramref name="rect"/> a stroke can change: the rectangle intersected with the selection bounds.</summary>
    public static PixelRect ClippedRect(SelectionMask? selection, PixelRect rect) =>
        selection is null ? rect : rect.Intersect(selection.Bounds);

    /// <param name="rect">Canvas rectangle of both patches.</param>
    /// <param name="before">Premultiplied RGBA8 before the edit, rows in <paramref name="order"/>.</param>
    /// <param name="after">The same pixels after the unrestricted edit.</param>
    public static byte[] Restrict(
        SelectionMask? selection, PixelRect rect, byte[] before, byte[] after, SurfaceRowOrder order = SurfaceRowOrder.TopFirst)
    {
        int expected = checked(rect.Width * rect.Height * 4);
        if (before.Length != expected || after.Length != expected)
            throw new ArgumentException("Both patches must be width * height * 4 bytes.");
        if (selection is null) return after;

        var result = new byte[expected];
        for (int row = 0; row < rect.Height; row++)
        {
            int canvasY = order == SurfaceRowOrder.TopFirst ? rect.Y + row : rect.Bottom - 1 - row;
            for (int col = 0; col < rect.Width; col++)
            {
                int m = selection[rect.X + col, canvasY];
                int i = (row * rect.Width + col) * 4;
                for (int c = 0; c < 4; c++)
                {
                    int b = before[i + c];
                    int a = after[i + c];
                    result[i + c] = m == 255 ? (byte)a : m == 0 ? (byte)b : (byte)(b + (((a - b) * m) + (a >= b ? 127 : -127)) / 255);
                }
            }
        }
        return result;
    }
}

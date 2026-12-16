using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Infinite;

/// <summary>
/// Lesson 36: draws the part of the plane the <see cref="Camera"/> sees into a screen-sized byte buffer (CPU reference).
/// For every screen pixel (sx, sy): world = floor((s + 0.5 − Offset) / Zoom), the nearest world pixel to the pixel centre (no filtering).
/// The result is composited over an opaque background (premultiplied "over": out = c + bg × (1 − a)), so every output alpha is 255.
/// Pixels outside the optional frame are darkened by <see cref="OutsideFrameFactor"/> so the "page" stays visible on the endless plane.
/// Cost ∝ screen pixels; the tile lookup is cached along a row, so a dictionary access happens once per tile run, not once per pixel.
/// Debts: zooming out below 1 skips pixels (aliasing; a mip chain would fix it), and the whole view is redrawn each time.
/// </summary>
public static class InfiniteRenderer
{
    public const float OutsideFrameFactor = 0.92f;

    public static void Render(
        InfiniteSurface surface, Camera camera, int width, int height, Span<byte> destination, bool bgra,
        Vector3 background, PixelRect? frame = null)
    {
        if (width <= 0 || height <= 0) return;
        if (destination.Length < checked(width * height * 4)) throw new ArgumentException("The destination is smaller than width * height * 4.", nameof(destination));

        float inverse = 1f / camera.Zoom;
        Vector2 offset = camera.Offset;
        int shift = surface.Shift;
        int mask = surface.Mask;
        int limit = InfiniteSurface.MaxCoordinate;
        float bgR = Math.Clamp(background.X, 0f, 1f) * 255f;
        float bgG = Math.Clamp(background.Y, 0f, 1f) * 255f;
        float bgB = Math.Clamp(background.Z, 0f, 1f) * 255f;
        int ri = bgra ? 2 : 0;
        int bi = bgra ? 0 : 2;

        for (int sy = 0; sy < height; sy++)
        {
            int wy = (int)MathF.Floor((sy + 0.5f - offset.Y) * inverse);
            bool rowInside = wy >= -limit && wy < limit;
            int cachedTx = int.MinValue;
            byte[]? tile = null;

            for (int sx = 0; sx < width; sx++)
            {
                int wx = (int)MathF.Floor((sx + 0.5f - offset.X) * inverse);
                float k = 1f;
                if (frame is { } f && (wx < f.X || wx >= f.Right || wy < f.Y || wy >= f.Bottom)) k = OutsideFrameFactor;

                float r = bgR * k, g = bgG * k, b = bgB * k;
                if (rowInside && wx >= -limit && wx < limit)
                {
                    int tx = wx >> shift;
                    if (tx != cachedTx)
                    {
                        cachedTx = tx;
                        tile = surface.TileAt(tx, wy >> shift);
                    }

                    if (tile is not null)
                    {
                        int i = (((wy & mask) << shift) + (wx & mask)) * 4;
                        float remaining = 1f - tile[i + 3] / 255f;
                        r = tile[i] + r * remaining;
                        g = tile[i + 1] + g * remaining;
                        b = tile[i + 2] + b * remaining;
                    }
                }

                int o = (sy * width + sx) * 4;
                destination[o + ri] = (byte)Math.Clamp((int)MathF.Round(r), 0, 255);
                destination[o + 1] = (byte)Math.Clamp((int)MathF.Round(g), 0, 255);
                destination[o + bi] = (byte)Math.Clamp((int)MathF.Round(b), 0, 255);
                destination[o + 3] = 255;
            }
        }
    }
}

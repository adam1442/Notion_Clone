using PaintApp.Core.Geometry;
using PaintApp.Core.Selection;
using PaintApp.Core.Transforms;

namespace PaintApp.Preview;

/// <summary>Lesson 21b pictures: reference output of the resampler (CPU), not a screenshot and not Photoshop. Every tile is zoomed x6 with nearest-neighbor so single pixels are visible.</summary>
public static class Figures21b
{
    private const int Size = 20, Zoom = 6, Tile = Size * Zoom, Gap = 8;

    /// <summary>A 20x20 premultiplied sprite: teal square with an orange "F" and a one-pixel white frame.</summary>
    private static byte[] Sprite()
    {
        var data = new byte[Size * Size * 4];
        void Put(int x, int y, byte r, byte g, byte b)
        {
            int i = (y * Size + x) * 4;
            data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = 255;
        }
        for (int y = 3; y < 17; y++)
        {
            for (int x = 3; x < 17; x++)
            {
                bool frame = x == 3 || x == 16 || y == 3 || y == 16;
                bool stem = x is >= 6 and <= 8 && y is >= 6 and <= 13;
                bool top = y is >= 6 and <= 7 && x is >= 6 and <= 13;
                bool middle = y is >= 9 and <= 10 && x is >= 6 and <= 11;
                if (frame) Put(x, y, 255, 255, 255);
                else if (stem || top || middle) Put(x, y, 240, 140, 30);
                else Put(x, y, 20, 110, 120);
            }
        }
        return data;
    }

    private static byte[] Zoomed(byte[] premultiplied, int channels, Func<int, byte[]> colorOf)
    {
        // returns straight RGBA8 of Tile x Tile: premultiplied value composited over a gray checkerboard
        var rgba = new byte[Tile * Tile * 4];
        for (int y = 0; y < Tile; y++)
        {
            for (int x = 0; x < Tile; x++)
            {
                int src = ((y / Zoom) * Size + x / Zoom) * channels;
                bool light = ((x / Zoom) + (y / Zoom)) % 2 == 0;
                int background = light ? 200 : 170;
                byte[] c = colorOf(src);   // r, g, b, a (premultiplied)
                int o = (y * Tile + x) * 4;
                for (int k = 0; k < 3; k++) rgba[o + k] = (byte)Math.Min(255, c[k] + background * (255 - c[3]) / 255);
                rgba[o + 3] = 255;
            }
        }
        return rgba;
    }

    private static byte[] Strip(params byte[][] tiles)
    {
        int width = tiles.Length * Tile + (tiles.Length - 1) * Gap;
        var rgba = new byte[width * Tile * 4];
        for (int i = 0; i < rgba.Length; i += 4) { rgba[i] = rgba[i + 1] = rgba[i + 2] = 255; rgba[i + 3] = 255; }
        for (int t = 0; t < tiles.Length; t++)
            for (int y = 0; y < Tile; y++)
                Array.Copy(tiles[t], y * Tile * 4, rgba, (y * width + t * (Tile + Gap)) * 4, Tile * 4);
        return rgba;
    }

    public static IEnumerable<RawFigure> Raw
    {
        get
        {
            byte[] sprite = Sprite();
            var canvas = new PixelRect(0, 0, Size, Size);
            Affine2 m = Affine2.Compose(10, 10, 1.15, 1.15, 25, 0, 0);

            byte[] Render(byte[] source) => Zoomed(source, 4, i => [source[i], source[i + 1], source[i + 2], source[i + 3]]);
            byte[] original = Render(sprite);
            byte[] nearest = Render(Resampler.Resample(sprite, Size, Size, 4, m, ResampleMode.Nearest, canvas));
            byte[] bilinear = Render(Resampler.Resample(sprite, Size, Size, 4, m, ResampleMode.Bilinear, canvas));
            yield return new RawFigure("l21b-resample", 3 * Tile + 2 * Gap, Tile, Strip(original, nearest, bilinear));

            // selection: the same ellipse, then rotated 30 degrees and scaled 1.3 with both modes (blue = selected)
            SelectionMask ellipse = SelectionShapes.Ellipse(Size, Size, 10f, 10f, 5.5f, 3.5f);
            Affine2 sm = Affine2.Compose(10, 10, 1.3, 1.3, 30, 0, 0);
            byte[] Mask(SelectionMask mask) => Zoomed(mask.Coverage.ToArray(), 1, i =>
            {
                byte a = mask.Coverage[i];
                return [(byte)(38 * a / 255), (byte)(102 * a / 255), (byte)(230 * a / 255), a];
            });
            yield return new RawFigure("l21b-selection", 3 * Tile + 2 * Gap, Tile, Strip(
                Mask(ellipse),
                Mask(SelectionTransform.Apply(ellipse, sm, ResampleMode.Nearest)),
                Mask(SelectionTransform.Apply(ellipse, sm, ResampleMode.Bilinear))));
        }
    }
}

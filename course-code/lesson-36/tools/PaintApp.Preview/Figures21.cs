using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;

namespace PaintApp.Preview;

/// <summary>Lesson 21 pictures: reference output of the selection code and of the CPU stroke raster, not a screenshot and not Photoshop.</summary>
public static class Figures21
{
    private const int TileW = 120, TileH = 90, Gap = 8;

    private static readonly Vector3 Blue = new(0.15f, 0.40f, 0.90f);

    /// <summary>Selection (blue = selected) of the two shapes, then Add, Subtract, Intersect and Feather 10.</summary>
    public static IEnumerable<RawFigure> Raw
    {
        get
        {
            SelectionMask circle = SelectionShapes.Ellipse(TileW, TileH, 48f, 45f, 30f, 30f);
            SelectionMask box = SelectionShapes.Rectangle(TileW, TileH, 55.5f, 22.5f, 105.5f, 70.5f);
            SelectionMask[] tiles =
            [
                circle.Combine(box, SelectionOp.Replace),
                circle,
                circle.Combine(box, SelectionOp.Add),
                circle.Combine(box, SelectionOp.Subtract),
                circle.Combine(box, SelectionOp.Intersect),
                circle.Combine(box, SelectionOp.Add).Feather(10f),
            ];
            // tile 0 shows the NEW shape alone (the box), tile 1 the old one (the circle)
            tiles[0] = box;

            int columns = 3, rows = 2;
            int width = columns * TileW + (columns - 1) * Gap;
            int height = rows * TileH + (rows - 1) * Gap;
            var rgba = new byte[width * height * 4];
            for (int i = 0; i < rgba.Length; i += 4) { rgba[i] = rgba[i + 1] = rgba[i + 2] = 190; rgba[i + 3] = 255; }

            for (int t = 0; t < tiles.Length; t++)
            {
                int ox = t % columns * (TileW + Gap), oy = t / columns * (TileH + Gap);
                for (int y = 0; y < TileH; y++)
                {
                    for (int x = 0; x < TileW; x++)
                    {
                        float c = tiles[t][x, y] / 255f;
                        int i = ((oy + y) * width + ox + x) * 4;
                        rgba[i] = (byte)MathF.Round((1f + (Blue.X - 1f) * c) * 255f);
                        rgba[i + 1] = (byte)MathF.Round((1f + (Blue.Y - 1f) * c) * 255f);
                        rgba[i + 2] = (byte)MathF.Round((1f + (Blue.Z - 1f) * c) * 255f);
                    }
                }
            }
            yield return new RawFigure("l21-selection-ops", width, height, rgba);
        }
    }

    /// <summary>The same stroke with a plain round brush and with a tip captured from a hand-made star (grayscale source, lasso + feather 1.5).</summary>
    public static IEnumerable<Figure> All
    {
        get
        {
            var page = new CpuLayerSurface(64, 64);
            page.Fill(new PixelRect(0, 0, 64, 64), new Vector4(1f, 1f, 1f, 1f));
            SelectionMask star = SelectionShapes.Polygon(64, 64, StarPoints(32f, 32f, 28f), FillRule.NonZero);
            // paint the star with a vertical gray ramp: dark at the top, light at the bottom
            for (int y = 0; y < 64; y++)
            {
                float g = 0.05f + 0.45f * y / 63f;
                for (int x = 0; x < 64; x++)
                {
                    if (star[x, y] == 0) continue;
                    float c = star[x, y] / 255f;
                    page.SetPixel(x, y, new Vector4(g * c + (1f - c), g * c + (1f - c), g * c + (1f - c), 1f));
                }
            }

            SelectionMask lasso = SelectionShapes.Polygon(64, 64, StarPoints(32f, 32f, 29.5f), FillRule.NonZero).Feather(1.5f);
            TipFromSelectionResult tip = BrushFromSelection.Create(lasso, page, SurfaceRowOrder.TopFirst, new TipFromSelectionOptions(TrimToInk: true));
            if (tip.Tip is null) throw new InvalidOperationException(tip.Error);

            var before = new BrushSettings { Diameter = 30f, Hardness = 0.8f, Spacing = 0.8f, Color = new Vector4(0.1f, 0.2f, 0.5f, 1f) };
            var after = new BrushSettings { Diameter = 30f, Spacing = 0.8f, Color = new Vector4(0.1f, 0.2f, 0.5f, 1f) };
            BrushFromSelection.Apply(after, tip.Tip, matchSize: false);
            yield return new Figure("l21-brush", before, after, Paths.Wave(24f, 1f));
        }
    }

    private static Vector2[] StarPoints(float cx, float cy, float r)
    {
        var p = new Vector2[5];
        for (int i = 0; i < 5; i++)
        {
            float t = -MathF.PI / 2 + i * 4 * MathF.PI / 5;
            p[i] = new Vector2(cx + r * MathF.Cos(t), cy + r * MathF.Sin(t));
        }
        return p;
    }
}

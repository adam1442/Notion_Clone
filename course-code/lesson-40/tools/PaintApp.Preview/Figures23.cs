using System.Numerics;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;
using PaintApp.Core.Vector;

namespace PaintApp.Preview;

/// <summary>
/// Lesson 23. Two CPU-reference pictures (not a photo of the app, not Photoshop):
/// l23-shapes: the same five shapes flattened with a very coarse tolerance (6 px, facets show) and with the default 0.1 px.
/// l23-stroke: left = the three joins (miter, bevel, round) of a zig-zag with a 90° and a sharp corner (the thin white line is the path),
/// right = three caps and a dashed star.
/// </summary>
public static class Figures23
{
    private const int W = 300, H = 170, Gap = 8;

    public static IEnumerable<RawFigure> Raw
    {
        get
        {
            VectorObject[] shapes = Shapes();
            yield return Compose("l23-shapes", [(Draw(shapes, W, H, 6f), W, H), (Draw(shapes, W, H, VectorRenderer.Tolerance), W, H)]);

            yield return Compose("l23-stroke", [(Draw(Joins(), W, H, VectorRenderer.Tolerance), W, H), (Draw(CapsAndDashes(), W, H, VectorRenderer.Tolerance), W, H)]);
        }
    }

    private static VectorStyle Look(VectorColor fill, VectorColor stroke, float width) => new() { Fill = fill, Stroke = stroke, StrokeWidth = width, Join = LineJoin.Round };

    private static VectorObject[] Shapes() =>
    [
        VectorObject.Create("rect", ShapeFactory.RoundedRectangle(14, 14, 100, 56, 16, 16), Look(new(255, 196, 80), new(120, 70, 0), 3)),
        VectorObject.Create("ellipse", ShapeFactory.Ellipse(190, 42, 56, 28), Look(new(120, 200, 255), new(0, 70, 140), 3)),
        VectorObject.Create("star", ShapeFactory.Star(62, 122, 38, 15, 5), Look(new(255, 120, 140), new(140, 0, 30), 3)),
        VectorObject.Create("hexagon", ShapeFactory.RegularPolygon(160, 122, 36, 6), Look(new(150, 230, 150), new(20, 100, 20), 3)),
        VectorObject.Create("circle", ShapeFactory.Ellipse(250, 122, 32, 32), Look(new(200, 170, 255), new(70, 20, 140), 3)),
    ];

    private static VectorObject[] Joins()
    {
        var list = new List<VectorObject>();
        LineJoin[] joins = [LineJoin.Miter, LineJoin.Bevel, LineJoin.Round];
        for (int i = 0; i < 3; i++)
        {
            float y = 10 + i * 54;
            VectorPath path = new PathBuilder().MoveTo(20, y + 34).LineTo(80, y + 34).LineTo(80, y + 6).LineTo(150, y + 40).LineTo(280, y + 34).Build();
            VectorStyle style = new() { Fill = null, Stroke = new VectorColor(40, 90, 180), StrokeWidth = 14, Join = joins[i], MiterLimit = 4f };
            list.Add(VectorObject.Create(joins[i].ToString(), path, style));
            list.Add(VectorObject.Create("axis", path, new VectorStyle { Fill = null, Stroke = new VectorColor(255, 255, 255), StrokeWidth = 1 }));
        }
        return [.. list];
    }

    private static VectorObject[] CapsAndDashes()
    {
        var list = new List<VectorObject>();
        LineCap[] caps = [LineCap.Butt, LineCap.Square, LineCap.Round];
        for (int i = 0; i < 3; i++)
        {
            VectorPath path = ShapeFactory.Line(30, 22 + i * 30, 120, 22 + i * 30);
            list.Add(VectorObject.Create(caps[i].ToString(), path, new VectorStyle { Fill = null, Stroke = new VectorColor(180, 60, 60), StrokeWidth = 18, Cap = caps[i] }));
            list.Add(VectorObject.Create("axis", path, new VectorStyle { Fill = null, Stroke = new VectorColor(255, 255, 255), StrokeWidth = 1 }));
        }
        list.Add(VectorObject.Create("dashed star", ShapeFactory.Star(215, 85, 70, 30, 5), new VectorStyle
        {
            Fill = null,
            Stroke = new VectorColor(30, 120, 80),
            StrokeWidth = 6,
            Cap = LineCap.Round,
            Join = LineJoin.Round,
            Dash = new float[] { 14, 10 },
        }));
        return [.. list];
    }

    /// <summary>Paints the objects over white paper with the chosen flattening tolerance (the default tolerance for the real renderer is 0.1).</summary>
    internal static byte[] Draw(VectorObject[] objects, int w, int h, float tolerance)
    {
        var image = new Vector4[w * h];
        foreach (VectorObject o in objects)
        {
            ShapeCoverage c = VectorRenderer.Rasterize(o, w, h, tolerance);
            Paint(image, w, c.Fill, o.Style.Fill);
            Paint(image, w, c.Stroke, o.Style.Stroke);
        }

        var rgba = new byte[w * h * 4];
        for (int i = 0; i < image.Length; i++)
        {
            Vector4 p = image[i];
            float paper = 1f - p.W;                                 // white paper under a premultiplied pixel
            rgba[i * 4 + 0] = CpuLayerSurface.ToByte(p.X + paper * 0.97f);
            rgba[i * 4 + 1] = CpuLayerSurface.ToByte(p.Y + paper * 0.97f);
            rgba[i * 4 + 2] = CpuLayerSurface.ToByte(p.Z + paper * 0.97f);
            rgba[i * 4 + 3] = 255;
        }
        return rgba;
    }

    private static void Paint(Vector4[] image, int w, SelectionMask? mask, VectorColor? color)
    {
        if (mask is null || color is not VectorColor c) return;
        for (int y = 0; y < mask.Height; y++)
        {
            for (int x = 0; x < w; x++)
            {
                byte cov = mask[x, y];
                if (cov == 0) continue;
                image[y * w + x] = PaintApp.Core.Compositing.PixelCompositor.Over(c.Premultiplied(cov / 255f), image[y * w + x]);
            }
        }
    }

    internal static RawFigure Compose(string name, (byte[] Rgba, int W, int H)[] tiles)
    {
        int width = tiles.Sum(t => t.W) + (tiles.Length + 1) * Gap;
        int height = tiles.Max(t => t.H) + 2 * Gap;
        var rgba = new byte[width * height * 4];
        for (int i = 0; i < rgba.Length; i += 4)
        {
            rgba[i] = rgba[i + 1] = rgba[i + 2] = 40;
            rgba[i + 3] = 255;
        }

        int left = Gap;
        foreach ((byte[] tile, int tw, int th) in tiles)
        {
            for (int y = 0; y < th; y++) Array.Copy(tile, y * tw * 4, rgba, ((Gap + y) * width + left) * 4, tw * 4);
            left += tw + Gap;
        }
        return new RawFigure(name, width, height, rgba);
    }
}

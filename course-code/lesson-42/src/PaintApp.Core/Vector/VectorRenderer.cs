using System.Numerics;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Vector;

/// <summary>Anti-aliased coverage (0..255) of the two parts of one object. Null = that part is not painted.</summary>
public readonly record struct ShapeCoverage(SelectionMask? Fill, SelectionMask? Stroke);

/// <summary>
/// CPU reference renderer (our design). Pipeline per object:
///   path ─► Flatten(transform, tolerance) ─► [fill: ContourFill(rule)] and [stroke: Dasher ─► Stroker ─► ContourFill(NonZero)]
///   ─► coverage × color ─► Over onto what is below (fill first, then the stroke of the same object).
/// </summary>
public static class VectorRenderer
{
    public const float Tolerance = 0.1f;

    public static ShapeCoverage Rasterize(VectorObject obj, int width, int height, float tolerance = Tolerance)
    {
        if (!obj.IsDrawable) return default;
        List<Polyline> lines = obj.Path.Flatten(obj.Transform, tolerance);

        SelectionMask? fill = null, stroke = null;
        if (obj.Style.Fill is not null)
        {
            // A fill always closes every sub-path (SVG rule), even if the path was left open.
            var contours = lines.Where(l => l.Points.Length >= 3).Select(l => l.Points).ToList();
            fill = ContourFill.Fill(width, height, contours, obj.Style.FillRule);
        }
        if (obj.Style.HasStroke)
        {
            List<Polyline> dashed = Dasher.Apply(lines, obj.Style.Dash, obj.Style.DashOffset);
            stroke = ContourFill.Fill(width, height, Stroker.Stroke(dashed, obj.Style.Geometry), FillRule.NonZero);
        }
        return new ShapeCoverage(fill, stroke);
    }

    /// <summary>Premultiplied float image (row 0 = top) of the whole scene on a transparent background.</summary>
    public static Vector4[] Render(VectorScene scene, int width, int height)
    {
        var image = new Vector4[checked(width * height)];
        foreach (VectorObject obj in scene.Objects)
        {
            ShapeCoverage c = Rasterize(obj, width, height);
            if (c.Fill is not null && obj.Style.Fill is VectorColor f) Paint(image, width, c.Fill, f);
            if (c.Stroke is not null && obj.Style.Stroke is VectorColor s) Paint(image, width, c.Stroke, s);
        }
        return image;
    }

    private static void Paint(Vector4[] image, int width, SelectionMask mask, VectorColor color)
    {
        PixelRect b = mask.Bounds;
        for (int y = b.Y; y < b.Bottom; y++)
        {
            for (int x = b.X; x < b.Right; x++)
            {
                byte cov = mask[x, y];
                if (cov == 0) continue;
                image[y * width + x] = PixelCompositor.Over(color.Premultiplied(cov / 255f), image[y * width + x]);
            }
        }
    }

    /// <summary>Straight RGBA8 (what a PNG export wants).</summary>
    public static byte[] RenderStraight(VectorScene scene, int width, int height)
    {
        Vector4[] image = Render(scene, width, height);
        var bytes = new byte[image.Length * 4];
        for (int i = 0; i < image.Length; i++)
        {
            Vector4 p = image[i];
            float a = p.W;
            bytes[i * 4 + 0] = CpuLayerSurface.ToByte(a > 0f ? p.X / a : 0f);
            bytes[i * 4 + 1] = CpuLayerSurface.ToByte(a > 0f ? p.Y / a : 0f);
            bytes[i * 4 + 2] = CpuLayerSurface.ToByte(a > 0f ? p.Z / a : 0f);
            bytes[i * 4 + 3] = CpuLayerSurface.ToByte(a);
        }
        return bytes;
    }

    /// <summary>
    /// "Rasterize": paints the scene into a pixel layer (Over, premultiplied) as ONE undo step. The vector scene itself is not changed;
    /// the caller decides whether to keep or delete the objects afterwards (keeping them and rasterizing again would paint them twice).
    /// </summary>
    public static StrokeCommit Commit(Layer? layer, VectorScene scene, string name = "Rasterize shapes")
    {
        if (layer is null) return new(StrokeCommitStatus.NoLayer, null);
        if (layer.Locked) return new(StrokeCommitStatus.LayerLocked, null);
        if (!layer.Visible) return new(StrokeCommitStatus.LayerHidden, null);

        ICpuPixels surface = LayerCompositor.AsCpu(layer);
        Vector4[] image = Render(scene, surface.Width, surface.Height);
        PixelRect rect = DirtyRect(image, surface.Width, surface.Height);
        if (rect.IsEmpty) return new(StrokeCommitStatus.NothingChanged, null);

        byte[] before = surface.ReadPixels(rect);
        byte[] after = (byte[])before.Clone();
        for (int row = 0; row < rect.Height; row++)
        {
            for (int col = 0; col < rect.Width; col++)
            {
                Vector4 s = image[(rect.Y + row) * surface.Width + rect.X + col];
                if (s.W <= 0f) continue;
                int i = (row * rect.Width + col) * 4;
                var d = new Vector4(before[i], before[i + 1], before[i + 2], before[i + 3]) / 255f;
                Vector4 result = PixelCompositor.Over(s, d);
                after[i] = CpuLayerSurface.ToByte(result.X);
                after[i + 1] = CpuLayerSurface.ToByte(result.Y);
                after[i + 2] = CpuLayerSurface.ToByte(result.Z);
                after[i + 3] = CpuLayerSurface.ToByte(result.W);
            }
        }
        if (before.AsSpan().SequenceEqual(after)) return new(StrokeCommitStatus.NothingChanged, null);

        surface.WritePixels(rect, after);
        return new(StrokeCommitStatus.Committed, new PixelPatchCommand(name, surface, rect, before, after));
    }

    private static PixelRect DirtyRect(Vector4[] image, int width, int height)
    {
        int x0 = width, y0 = height, x1 = -1, y1 = -1;
        for (int y = 0; y < height; y++)
        {
            for (int x = 0; x < width; x++)
            {
                if (image[y * width + x].W <= 0f) continue;
                x0 = Math.Min(x0, x);
                x1 = Math.Max(x1, x);
                y0 = Math.Min(y0, y);
                y1 = Math.Max(y1, y);
            }
        }
        return x1 < 0 ? PixelRect.Empty : new PixelRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1);
    }

    /// <summary>
    /// True when <paramref name="point"/> (canvas pixels) is inside the fill (using the fill rule) or within half the stroke width + <paramref name="tolerance"/> of the path.
    /// Approximation: the stroke test uses the distance to the (undashed) centre line, so a butt cap and a miter corner count as round.
    /// </summary>
    public static bool HitTest(VectorObject obj, Vector2 point, float tolerance = 2f)
    {
        if (!obj.IsDrawable || !float.IsFinite(point.X) || !float.IsFinite(point.Y)) return false;
        List<Polyline> lines = obj.Path.Flatten(obj.Transform, Tolerance);

        if (obj.Style.Fill is not null && Winding(lines, point, obj.Style.FillRule)) return true;
        if (!obj.Style.HasStroke) return false;

        float reach = obj.Style.StrokeWidth / 2f + MathF.Max(tolerance, 0f);
        foreach (Polyline line in lines)
        {
            int n = line.Points.Length;
            if (n == 1 && (line.Points[0] - point).Length() <= reach) return true;
            for (int i = 0; i + 1 < n + (line.Closed ? 1 : 0); i++)
                if (DistanceToSegment(point, line.Points[i], line.Points[(i + 1) % n]) <= reach) return true;
        }
        return false;
    }

    private static bool Winding(List<Polyline> lines, Vector2 p, FillRule rule)
    {
        int winding = 0;
        foreach (Polyline line in lines)
        {
            Vector2[] pts = line.Points;
            if (pts.Length < 3) continue;
            for (int i = 0; i < pts.Length; i++)
            {
                Vector2 a = pts[i], b = pts[(i + 1) % pts.Length];
                if (a.Y == b.Y) continue;
                bool crosses = (a.Y <= p.Y && p.Y < b.Y) || (b.Y <= p.Y && p.Y < a.Y);
                if (!crosses) continue;
                float x = a.X + (p.Y - a.Y) * (b.X - a.X) / (b.Y - a.Y);
                if (x > p.X) winding += b.Y > a.Y ? 1 : -1;
            }
        }
        return rule == FillRule.EvenOdd ? (winding & 1) != 0 : winding != 0;
    }

    private static float DistanceToSegment(Vector2 p, Vector2 a, Vector2 b)
    {
        Vector2 ab = b - a;
        float len2 = ab.LengthSquared();
        float t = len2 <= 0f ? 0f : Math.Clamp(Vector2.Dot(p - a, ab) / len2, 0f, 1f);
        return (p - (a + t * ab)).Length();
    }
}

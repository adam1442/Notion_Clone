using System.Numerics;

namespace PaintApp.Core.Vector;

public enum LineCap
{
    Butt,
    Square,
    Round,
}

public enum LineJoin
{
    Miter,
    Bevel,
    Round,
}

/// <summary>Stroke geometry settings, all in device pixels (the stroke does NOT scale with the object's transform; see lesson 23).</summary>
public readonly record struct StrokeGeometry(float Width, LineCap Cap = LineCap.Butt, LineJoin Join = LineJoin.Miter, float MiterLimit = 4f);

/// <summary>
/// Turns polylines into closed contours whose NON-ZERO union is the stroked area (our design; the join and cap definitions follow SVG 1.1 and the HTML canvas spec).
/// Every piece (segment rectangle, join wedge, cap) is a separate convex contour, oriented the same way, so overlaps simply add winding and never cancel.
/// </summary>
public static class Stroker
{
    /// <summary>Largest allowed distance between a round join/cap and the true circle, in pixels.</summary>
    public const float ArcTolerance = 0.05f;

    public static List<Vector2[]> Stroke(IReadOnlyList<Polyline> lines, StrokeGeometry g)
    {
        var contours = new List<Vector2[]>();
        if (!float.IsFinite(g.Width) || g.Width <= 0f) return contours;
        float hw = g.Width / 2f;
        float miterLimit = float.IsFinite(g.MiterLimit) ? MathF.Max(g.MiterLimit, 1f) : 4f;

        foreach (Polyline line in lines)
        {
            Vector2[] p = Dedupe(line.Points, line.Closed);
            if (p.Length == 1)
            {
                if (g.Cap == LineCap.Round) Emit(contours, Circle(p[0], hw));
                else if (g.Cap == LineCap.Square) Emit(contours, [p[0] + new Vector2(-hw, -hw), p[0] + new Vector2(hw, -hw), p[0] + new Vector2(hw, hw), p[0] + new Vector2(-hw, hw)]);
                continue;
            }

            int segments = line.Closed ? p.Length : p.Length - 1;
            for (int i = 0; i < segments; i++)
            {
                Vector2 a = p[i], b = p[(i + 1) % p.Length];
                Vector2 d = Vector2.Normalize(b - a);
                Vector2 n = new Vector2(-d.Y, d.X) * hw;
                Emit(contours, [a + n, b + n, b - n, a - n]);
            }

            int joinStart = line.Closed ? 0 : 1, joinEnd = line.Closed ? p.Length : p.Length - 1;
            for (int i = joinStart; i < joinEnd; i++)
            {
                Vector2 prev = p[(i - 1 + p.Length) % p.Length], at = p[i], next = p[(i + 1) % p.Length];
                Join(contours, prev, at, next, hw, g.Join, miterLimit);
            }

            if (!line.Closed)
            {
                Cap(contours, p[0], Vector2.Normalize(p[0] - p[1]), hw, g.Cap);
                Cap(contours, p[^1], Vector2.Normalize(p[^1] - p[^2]), hw, g.Cap);
            }
        }
        return contours;
    }

    private static Vector2[] Dedupe(Vector2[] points, bool closed)
    {
        var list = new List<Vector2>(points.Length);
        foreach (Vector2 q in points)
            if (list.Count == 0 || (q - list[^1]).LengthSquared() > 1e-10f) list.Add(q);
        if (closed && list.Count > 1 && (list[0] - list[^1]).LengthSquared() <= 1e-10f) list.RemoveAt(list.Count - 1);
        return [.. list];
    }

    private static void Join(List<Vector2[]> output, Vector2 prev, Vector2 at, Vector2 next, float hw, LineJoin join, float miterLimit)
    {
        Vector2 d0 = Vector2.Normalize(at - prev), d1 = Vector2.Normalize(next - at);
        float cross = d0.X * d1.Y - d0.Y * d1.X, dot = Vector2.Dot(d0, d1);
        if (MathF.Abs(cross) < 1e-6f && dot > 0f) return;                 // straight on: the two rectangles already touch

        // The outer side is the side the path turns AWAY from. With n = (−dy, dx): cross > 0 turns toward +n, so the outer side is −n.
        float side = cross > 0f ? -1f : 1f;
        Vector2 u0 = new(-d0.Y, d0.X), u1 = new(-d1.Y, d1.X);
        Vector2 a = at + side * hw * u0, b = at + side * hw * u1;

        switch (join)
        {
            case LineJoin.Round:
                {
                    float sweep = MathF.Atan2(cross, dot);                 // signed turn angle φ; rotating u0 by φ gives u1
                    float step = 2f * MathF.Acos(MathF.Max(1f - ArcTolerance / MathF.Max(hw, ArcTolerance), -1f));
                    int n = Math.Clamp((int)MathF.Ceiling(MathF.Abs(sweep) / MathF.Max(step, 0.05f)), 1, 256);
                    var fan = new List<Vector2>(n + 2) { at };
                    for (int i = 0; i <= n; i++)
                    {
                        float t = sweep * i / n, c = MathF.Cos(t), s = MathF.Sin(t);
                        Vector2 v = new(u0.X * c - u0.Y * s, u0.X * s + u0.Y * c);
                        fan.Add(at + side * hw * v);
                    }
                    Emit(output, [.. fan]);
                    break;
                }
            case LineJoin.Miter:
                {
                    // Miter length / width = 1 / sin(θ/2), θ = angle between the segments = π − φ  ⇒  1 / cos(φ/2) = 1 / sqrt((1 + dot) / 2).
                    float ratio = 1f / MathF.Sqrt(MathF.Max((1f + dot) / 2f, 1e-12f));
                    if (ratio <= miterLimit)
                    {
                        Vector2 tip = at + side * hw * (u0 + u1) / (1f + dot);
                        Emit(output, [at, a, tip, b]);
                        break;
                    }
                    goto default;                                          // beyond the limit: SVG and canvas fall back to a bevel
                }
            default:
                Emit(output, [at, a, b]);
                break;
        }
    }

    /// <summary><paramref name="outward"/> is the unit direction that leaves the line at this end.</summary>
    private static void Cap(List<Vector2[]> output, Vector2 end, Vector2 outward, float hw, LineCap cap)
    {
        Vector2 n = new Vector2(-outward.Y, outward.X);
        switch (cap)
        {
            case LineCap.Square:
                Emit(output, [end + n * hw, end + n * hw + outward * hw, end - n * hw + outward * hw, end - n * hw]);
                break;
            case LineCap.Round:
                {
                    int count = Math.Clamp((int)MathF.Ceiling(MathF.PI / MathF.Max(2f * MathF.Acos(MathF.Max(1f - ArcTolerance / MathF.Max(hw, ArcTolerance), -1f)), 0.05f)), 2, 256);
                    var half = new Vector2[count + 1];
                    for (int i = 0; i <= count; i++)
                    {
                        float t = MathF.PI * i / count;                    // +n → outward → −n
                        half[i] = end + hw * (MathF.Cos(t) * n + MathF.Sin(t) * outward);
                    }
                    Emit(output, half);
                    break;
                }
        }
    }

    private static Vector2[] Circle(Vector2 center, float radius)
    {
        int count = Math.Clamp((int)MathF.Ceiling(MathF.PI / MathF.Max(MathF.Acos(MathF.Max(1f - ArcTolerance / MathF.Max(radius, ArcTolerance), -1f)), 0.02f)), 8, 512);
        var points = new Vector2[count];
        for (int i = 0; i < count; i++)
        {
            float t = 2f * MathF.PI * i / count;
            points[i] = center + radius * new Vector2(MathF.Cos(t), MathF.Sin(t));
        }
        return points;
    }

    /// <summary>Adds a contour with a positive signed area (so the non-zero union of many contours never cancels itself).</summary>
    private static void Emit(List<Vector2[]> output, Vector2[] contour)
    {
        double area = 0;
        for (int i = 0; i < contour.Length; i++)
        {
            Vector2 a = contour[i], b = contour[(i + 1) % contour.Length];
            area += (double)a.X * b.Y - (double)b.X * a.Y;
        }
        if (area == 0) return;
        if (area < 0) Array.Reverse(contour);
        output.Add(contour);
    }
}

/// <summary>Cuts polylines into dashes. The pattern is "on, off, on, off…"; an odd-length pattern is repeated twice (SVG and canvas rule).</summary>
public static class Dasher
{
    public static List<Polyline> Apply(IReadOnlyList<Polyline> lines, IReadOnlyList<float>? pattern, float offset)
    {
        if (pattern is null || pattern.Count == 0) return [.. lines];
        float[] cycle = pattern.Count % 2 == 1 ? [.. pattern, .. pattern] : [.. pattern];
        float total = 0f;
        foreach (float v in cycle)
        {
            if (!float.IsFinite(v) || v < 0f) return [.. lines];          // invalid pattern: ignore it (SVG does the same)
            total += v;
        }
        if (total <= 0f) return [.. lines];
        if (!float.IsFinite(offset)) offset = 0f;

        var result = new List<Polyline>();
        foreach (Polyline line in lines)
        {
            Vector2[] points = line.Closed ? [.. line.Points, line.Points[0]] : line.Points;
            if (points.Length < 2) continue;                              // a lone dot has no length; it stays out of dashed strokes

            // Find the position inside the cycle that the first point starts at.
            float phase = ((offset % total) + total) % total;
            int index = 0;
            while (phase > 0f && phase >= cycle[index])                  // phase 0 stays on entry 0, so a zero-length first dash still makes a dot
            {
                phase -= cycle[index];
                index = (index + 1) % cycle.Length;
            }
            float remaining = cycle[index] - phase;
            bool on = index % 2 == 0;

            var dash = new List<Vector2>();
            if (on) dash.Add(points[0]);
            for (int i = 0; i + 1 < points.Length; i++)
            {
                Vector2 a = points[i], b = points[i + 1];
                float length = (b - a).Length();
                float travelled = 0f;
                while (length - travelled > remaining)
                {
                    travelled += remaining;
                    Vector2 cut = a + (b - a) * (travelled / length);
                    if (on)
                    {
                        dash.Add(cut);
                        result.Add(new Polyline([.. dash], false));
                        dash.Clear();
                    }
                    else dash.Add(cut);
                    on = !on;
                    index = (index + 1) % cycle.Length;
                    remaining = cycle[index];
                }
                remaining -= length - travelled;
                if (on) dash.Add(b);
            }
            if (on && dash.Count > 1) result.Add(new Polyline([.. dash], false));
        }
        return result;
    }
}

using System.Numerics;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Vector;

/// <summary>
/// Anti-aliased scanline fill of MANY contours at once (a path with holes, or the pieces of a stroke). Same idea as <see cref="SelectionShapes.Polygon"/>
/// (4 sample lines per pixel row, exact horizontal coverage) but the edges of all contours share one winding count.
/// The result is a <see cref="SelectionMask"/>, so a shape can also be used as a selection (lesson 21) without any conversion.
/// </summary>
public static class ContourFill
{
    public const int SubScanlines = SelectionShapes.SubScanlines;

    private readonly record struct Edge(float X0, float Y0, float X1, float Y1, int Direction, float MinY, float MaxY);

    public static SelectionMask Fill(int width, int height, IReadOnlyList<Vector2[]> contours, FillRule rule)
    {
        var data = new byte[checked(width * height)];
        var edges = new List<Edge>();
        float minY = float.MaxValue, maxY = float.MinValue;
        foreach (Vector2[] c in contours)
        {
            if (c.Length < 3) continue;
            for (int i = 0; i < c.Length; i++)
            {
                Vector2 a = c[i], b = c[(i + 1) % c.Length];
                if (!float.IsFinite(a.X) || !float.IsFinite(a.Y) || !float.IsFinite(b.X) || !float.IsFinite(b.Y)) continue;
                if (a.Y == b.Y) continue;
                edges.Add(new Edge(a.X, a.Y, b.X, b.Y, b.Y > a.Y ? 1 : -1, MathF.Min(a.Y, b.Y), MathF.Max(a.Y, b.Y)));
                minY = MathF.Min(minY, MathF.Min(a.Y, b.Y));
                maxY = MathF.Max(maxY, MathF.Max(a.Y, b.Y));
            }
        }
        if (edges.Count == 0) return new SelectionMask(width, height, data);

        int rowStart = (int)Math.Max(0f, MathF.Floor(minY));
        int rowEnd = (int)Math.Min(height - 1f, MathF.Floor(maxY));
        var accumulator = new float[width];
        var crossings = new List<(float X, int Direction)>();
        var rowEdges = new List<Edge>();
        float weight = 1f / SubScanlines;

        for (int y = rowStart; y <= rowEnd; y++)
        {
            rowEdges.Clear();
            foreach (Edge e in edges)
                if (e.MaxY >= y && e.MinY < y + 1) rowEdges.Add(e);
            if (rowEdges.Count == 0) continue;

            Array.Clear(accumulator);
            for (int s = 0; s < SubScanlines; s++)
            {
                float sampleY = y + (s + 0.5f) / SubScanlines;
                crossings.Clear();
                foreach (Edge e in rowEdges)
                {
                    bool crosses = e.Direction > 0 ? e.Y0 <= sampleY && sampleY < e.Y1 : e.Y1 <= sampleY && sampleY < e.Y0;
                    if (!crosses) continue;
                    crossings.Add((e.X0 + (sampleY - e.Y0) * (e.X1 - e.X0) / (e.Y1 - e.Y0), e.Direction));
                }
                crossings.Sort((p, q) => p.X.CompareTo(q.X));

                int winding = 0;
                float spanStart = 0f;
                foreach ((float x, int direction) in crossings)
                {
                    bool before = Inside(winding, rule);
                    winding += direction;
                    bool after = Inside(winding, rule);
                    if (!before && after) spanStart = x;
                    else if (before && !after) AddSpan(accumulator, spanStart, x, weight);
                }
            }
            for (int x = 0; x < width; x++) data[y * width + x] = (byte)MathF.Round(MathF.Min(accumulator[x], 1f) * 255f);
        }
        return new SelectionMask(width, height, data);
    }

    private static bool Inside(int winding, FillRule rule) => rule == FillRule.EvenOdd ? (winding & 1) != 0 : winding != 0;

    private static void AddSpan(float[] row, float x0, float x1, float weight)
    {
        x0 = Math.Max(x0, 0f);
        x1 = Math.Min(x1, row.Length);
        if (x1 <= x0) return;

        int i0 = (int)MathF.Floor(x0), i1 = (int)MathF.Floor(x1);
        if (i0 == i1)
        {
            row[i0] += (x1 - x0) * weight;
            return;
        }
        row[i0] += (i0 + 1 - x0) * weight;
        for (int i = i0 + 1; i < i1; i++) row[i] += weight;
        if (i1 < row.Length) row[i1] += (x1 - i1) * weight;
    }
}

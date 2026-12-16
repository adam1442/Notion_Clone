using System.Numerics;

namespace PaintApp.Core.Selection;

/// <summary>Fill rule of a polygon (same meaning as System.Windows.Media.FillRule).</summary>
public enum FillRule
{
    EvenOdd,
    NonZero,
}

/// <summary>Anti-aliased rasterizers for selection shapes. Coordinates are in canvas pixels (x right, y down); pixel (i, j) covers [i, i+1] × [j, j+1].</summary>
public static class SelectionShapes
{
    /// <summary>Vertical samples per pixel row for polygons (horizontal coverage is exact).</summary>
    public const int SubScanlines = 4;

    /// <summary>Largest distance (pixels) between the polygon that approximates an ellipse and the true curve.</summary>
    public const float EllipseTolerance = 0.05f;

    /// <summary>Exact area coverage of an axis-aligned rectangle (fractional edges give fractional coverage).</summary>
    public static SelectionMask Rectangle(int width, int height, float left, float top, float right, float bottom)
    {
        if (right < left) (left, right) = (right, left);
        if (bottom < top) (top, bottom) = (bottom, top);

        var data = new byte[checked(width * height)];
        for (int y = 0; y < height; y++)
        {
            float cy = Overlap(y, top, bottom);
            if (cy <= 0f) continue;
            for (int x = 0; x < width; x++)
            {
                float cx = Overlap(x, left, right);
                data[y * width + x] = (byte)MathF.Round(cx * cy * 255f);
            }
        }
        return new SelectionMask(width, height, data);
    }

    private static float Overlap(int cell, float a, float b) => Math.Clamp(MathF.Min(cell + 1, b) - MathF.Max(cell, a), 0f, 1f);

    /// <summary>Ellipse as a polygon whose vertices lie on the curve (so it is at most <see cref="EllipseTolerance"/> px too small).</summary>
    public static SelectionMask Ellipse(int width, int height, float centerX, float centerY, float radiusX, float radiusY)
    {
        radiusX = MathF.Abs(radiusX);
        radiusY = MathF.Abs(radiusY);
        float r = MathF.Max(radiusX, radiusY);
        if (r <= 0f) return SelectionMask.Empty(width, height);

        int n = r <= EllipseTolerance
            ? 16
            : Math.Clamp((int)MathF.Ceiling(MathF.PI / MathF.Acos(1f - EllipseTolerance / r)), 16, 4096);
        var points = new Vector2[n];
        for (int i = 0; i < n; i++)
        {
            float t = 2f * MathF.PI * i / n;
            points[i] = new Vector2(centerX + radiusX * MathF.Cos(t), centerY + radiusY * MathF.Sin(t));
        }
        return Polygon(width, height, points, FillRule.NonZero);
    }

    /// <summary>Scanline polygon fill: <see cref="SubScanlines"/> sample lines per row, exact horizontal coverage of every span.</summary>
    public static SelectionMask Polygon(int width, int height, IReadOnlyList<Vector2> points, FillRule rule)
    {
        var data = new byte[checked(width * height)];
        if (points.Count < 3) return new SelectionMask(width, height, data);

        float minY = float.MaxValue, maxY = float.MinValue;
        foreach (Vector2 p in points)
        {
            minY = MathF.Min(minY, p.Y);
            maxY = MathF.Max(maxY, p.Y);
        }
        int rowStart = Math.Max(0, (int)MathF.Floor(minY));
        int rowEnd = Math.Min(height - 1, (int)MathF.Floor(maxY));

        var accumulator = new float[width];
        var crossings = new List<(float X, int Direction)>();
        float weight = 1f / SubScanlines;

        for (int y = rowStart; y <= rowEnd; y++)
        {
            Array.Clear(accumulator);
            for (int s = 0; s < SubScanlines; s++)
            {
                float sampleY = y + (s + 0.5f) / SubScanlines;
                crossings.Clear();
                for (int i = 0; i < points.Count; i++)
                {
                    Vector2 a = points[i];
                    Vector2 b = points[(i + 1) % points.Count];
                    if (a.Y == b.Y) continue;
                    bool crosses = (a.Y <= sampleY && sampleY < b.Y) || (b.Y <= sampleY && sampleY < a.Y);
                    if (!crosses) continue;
                    float x = a.X + (sampleY - a.Y) * (b.X - a.X) / (b.Y - a.Y);
                    crossings.Add((x, b.Y > a.Y ? 1 : -1));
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

        int i0 = (int)MathF.Floor(x0);
        int i1 = (int)MathF.Floor(x1);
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

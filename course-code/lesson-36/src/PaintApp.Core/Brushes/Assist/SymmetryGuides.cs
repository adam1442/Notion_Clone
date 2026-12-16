using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Brushes.Assist;

public readonly record struct GuideSegment(Vector2 A, Vector2 B);

/// <summary>
/// The lines the UI draws over the canvas so the user sees where the mirrors are (our design). Pure geometry, no WPF:
/// every guide is clipped to the visible rectangle (slab method), so the view layer only strokes the segments it gets back.
/// Mirror lines are full lines; the "spokes" of radial symmetry are half-lines starting at the center.
/// </summary>
public static class SymmetryGuides
{
    public static IReadOnlyList<GuideSegment> Lines(StrokeAssist assist, PixelRect view)
    {
        var result = new List<GuideSegment>();
        Vector2 c = assist.Axis;
        float theta = assist.AxisAngleDegrees * MathF.PI / 180f;

        switch (assist.Symmetry)
        {
            case SymmetryKind.Vertical: Add(result, c, new Vector2(0, 1), view, ray: false); break;
            case SymmetryKind.Horizontal: Add(result, c, new Vector2(1, 0), view, ray: false); break;
            case SymmetryKind.Both:
                Add(result, c, new Vector2(0, 1), view, ray: false);
                Add(result, c, new Vector2(1, 0), view, ray: false);
                break;
            case SymmetryKind.Line: Add(result, c, Direction(theta), view, ray: false); break;
            case SymmetryKind.Radial:
                for (int k = 0; k < assist.RadialCount; k++) Add(result, c, Direction(MathF.Tau * k / assist.RadialCount), view, ray: true);
                break;
            case SymmetryKind.Kaleidoscope:
                for (int k = 0; k < assist.RadialCount; k++) Add(result, c, Direction(theta + MathF.PI * k / assist.RadialCount), view, ray: false);
                break;
        }

        return result;
    }

    public static Vector2 Direction(float radians) => new(MathF.Cos(radians), MathF.Sin(radians));

    private static void Add(List<GuideSegment> list, Vector2 origin, Vector2 dir, PixelRect view, bool ray)
    {
        if (Clip(origin, dir, view, ray) is { } segment) list.Add(segment);
    }

    /// <summary>Part of the line (or half-line) origin + t·dir that lies inside <paramref name="rect"/>; null when it misses or is shorter than 1e-3 px.</summary>
    public static GuideSegment? Clip(Vector2 origin, Vector2 dir, PixelRect rect, bool ray)
    {
        float t0 = ray ? 0f : float.NegativeInfinity, t1 = float.PositiveInfinity;
        if (!Slab(origin.X, dir.X, rect.X, rect.Right, ref t0, ref t1)) return null;
        if (!Slab(origin.Y, dir.Y, rect.Y, rect.Bottom, ref t0, ref t1)) return null;
        if (t1 - t0 < 1e-3f || float.IsInfinity(t0) || float.IsInfinity(t1)) return null;
        return new GuideSegment(origin + dir * t0, origin + dir * t1);
    }

    private static bool Slab(float o, float d, float min, float max, ref float t0, ref float t1)
    {
        if (MathF.Abs(d) < 1e-9f) return o >= min && o <= max;
        float a = (min - o) / d, b = (max - o) / d;
        if (a > b) (a, b) = (b, a);
        t0 = MathF.Max(t0, a);
        t1 = MathF.Min(t1, b);
        return t0 <= t1;
    }
}

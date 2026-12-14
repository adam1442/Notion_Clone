using System.Numerics;

namespace PaintApp.Core.Brushes;

public static class PathSmoothing
{
    /// <summary>Cubic Hermite curve: passes through p1 (t = 0) and p2 (t = 1) with tangents m1 and m2 (position units per unit t).</summary>
    public static Vector2 Hermite(Vector2 p1, Vector2 m1, Vector2 p2, Vector2 m2, float t)
    {
        if (t <= 0f) return p1;
        if (t >= 1f) return p2;

        float t2 = t * t;
        float t3 = t2 * t;
        float h00 = 2f * t3 - 3f * t2 + 1f;
        float h10 = t3 - 2f * t2 + t;
        float h01 = -2f * t3 + 3f * t2;
        float h11 = t3 - t2;
        return h00 * p1 + h10 * m1 + h01 * p2 + h11 * m2;
    }
}

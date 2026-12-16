using System.Numerics;

namespace PaintApp.Core.Vector;

/// <summary>
/// Signed distance functions (negative inside, in pixels) and the coverage they imply. This is the tested CPU twin of the GLSL in
/// <c>VectorSdfGlsl</c>: the GPU path would call the same formulas per fragment. Shapes here are exact for rounded rectangles and capsules only.
/// The formulas are the well-known ones collected by Inigo Quilez (sdRoundedBox, sdSegment).
/// </summary>
public static class ShapeSdf
{
    /// <summary>Rounded rectangle centred at the origin. <paramref name="radius"/> must be ≤ min(half.X, half.Y).</summary>
    public static float RoundedRect(Vector2 p, Vector2 half, float radius)
    {
        Vector2 q = Vector2.Abs(p) - half + new Vector2(radius);
        return Vector2.Max(q, Vector2.Zero).Length() + MathF.Min(MathF.Max(q.X, q.Y), 0f) - radius;
    }

    /// <summary>Capsule: all points within <paramref name="radius"/> of the segment a–b (a stroked line with round caps).</summary>
    public static float Capsule(Vector2 p, Vector2 a, Vector2 b, float radius)
    {
        Vector2 pa = p - a, ba = b - a;
        float len2 = ba.LengthSquared();
        float h = len2 <= 0f ? 0f : Math.Clamp(Vector2.Dot(pa, ba) / len2, 0f, 1f);
        return (pa - ba * h).Length() - radius;
    }

    /// <summary>One-pixel linear ramp across the edge: d ≤ −0.5 → 1, d ≥ 0.5 → 0 (a box filter of the edge; the GPU would use fwidth(d) to scale it).</summary>
    public static float Coverage(float distance) => Math.Clamp(0.5f - distance, 0f, 1f);
}

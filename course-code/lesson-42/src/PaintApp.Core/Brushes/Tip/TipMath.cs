using System.Numerics;

namespace PaintApp.Core.Brushes.Tip;

/// <summary>CPU reference of the tip shader. Pure functions: easy to test.</summary>
public static class TipMath
{
    /// <summary>Maps a canvas pixel to tip-local coordinates: x along the major axis, y along the minor axis, both normalized to the radius.</summary>
    public static Vector2 ToLocal(in Dab dab, Vector2 pixel)
    {
        float radius = dab.Diameter * 0.5f;
        Vector2 d = pixel - dab.Position;
        float c = MathF.Cos(dab.Angle);
        float s = MathF.Sin(dab.Angle);

        float x = (c * d.X + s * d.Y) / radius;
        float y = (-s * d.X + c * d.Y) / (radius * dab.Roundness);
        if (dab.FlipX) x = -x;
        if (dab.FlipY) y = -y;
        return new Vector2(x, y);
    }

    /// <summary>Edge profile: 1 inside, 0 outside, smooth ramp of width max(1 - hardness, pixelWidth) just inside dist = 1.</summary>
    public static float Edge(float dist, float hardness, float pixelWidth)
    {
        float soft = MathF.Max(1f - hardness, pixelWidth);
        float t = Math.Clamp((1f - dist) / soft, 0f, 1f);
        return t * t * (3f - 2f * t);
    }

    /// <summary>Tip coverage 0..1 at the center of <paramref name="pixel"/> (before flow and color).</summary>
    public static float Coverage(in Dab dab, TipKind kind, float hardness, TipMask? image, Vector2 pixel)
    {
        Vector2 p = ToLocal(in dab, pixel);

        if (kind == TipKind.Image)
        {
            if (image is null || MathF.Abs(p.X) > 1f || MathF.Abs(p.Y) > 1f) return 0f;
            return image.Sample((p.X + 1f) * 0.5f, (p.Y + 1f) * 0.5f);
        }

        float dist = kind == TipKind.Square ? MathF.Max(MathF.Abs(p.X), MathF.Abs(p.Y)) : p.Length();
        float radius = dab.Diameter * 0.5f;
        float pixelWidth = 1.5f / (radius * MathF.Min(1f, dab.Roundness)); // CPU stand-in for 1.5 * fwidth(dist)
        return Edge(dist, hardness, pixelWidth);
    }
}

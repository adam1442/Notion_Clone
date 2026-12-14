namespace PaintApp.Core.Brushes.Engine;

public static class AngleMath
{
    /// <summary>Interpolates angles (radians) along the shortest arc. The result is not wrapped.</summary>
    public static float Lerp(float a, float b, float t)
    {
        float d = b - a;
        d -= MathF.Tau * MathF.Floor((d + MathF.PI) / MathF.Tau);
        return a + d * t;
    }
}

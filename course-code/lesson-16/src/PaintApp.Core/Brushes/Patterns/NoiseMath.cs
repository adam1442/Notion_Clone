using PaintApp.Core.Brushes.Dual;

namespace PaintApp.Core.Brushes.Patterns;

/// <summary>
/// Pure math of the Noise parameter (our design): a dab's partially covered pixels get random grain; fully covered and empty pixels do not.
/// <c>a' = clamp(a + amount * (2u - 1) * 4a(1 - a))</c> with u uniform in [0, 1). GLSL twin: <c>BrushRenderer</c> (change both together).
/// </summary>
public static class NoiseMath
{
    public const uint Salt = 0x4E4F4953u; // "NOIS"

    /// <summary>Seeds travel as k / 2^24 so a float holds them exactly.</summary>
    public static uint SeedOf(float seed) => (uint)(seed * 16777216f);

    /// <summary>Uniform [0, 1) for the pixel (x, y) of a dab with this seed. Same hash as the Dual Brush lattice (tested for avalanche in lesson 14).</summary>
    public static float Hash(uint seed, int x, int y) => DualMath.Hash(seed, x, y, 0, Salt);

    public static float Perturb(float alpha, float amount, float u)
    {
        float edgeWeight = 4f * alpha * (1f - alpha); // 0 at 0 and 1, 1 at 0.5
        return Math.Clamp(alpha + amount * (2f * u - 1f) * edgeWeight, 0f, 1f);
    }
}

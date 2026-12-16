using System.Numerics;

namespace PaintApp.Core.Brushes.Smudge;

/// <summary>
/// The per-dab arithmetic of smudge. Pure functions; <c>SmudgeGlsl</c> is the hand-written GLSL twin (NOT RUN on a GPU).
/// Our design, not Photoshop's formula. With coverage m (0..1, the tip shape), strength S (0..1) and step factor k:
///   deposit  a = 1 - (1 - m*S)^k        canvas' = lerp(canvas, carried, a)
///   pickup   w = m * (1 - S^k)          carried' = lerp(carried, canvas, w)
/// Why powers: "remaining fraction" multiplies, so two half steps (k/2 each) leave exactly the same fraction as one step (k).
/// That makes the result independent of how the stroke was cut into dabs (spacing invariance).
/// </summary>
public static class SmudgeMath
{
    /// <summary>Upper limit of k, so a huge jump (a scattered dab, a fast flick) cannot wipe the whole footprint in one go.</summary>
    public const float MaxStepFactor = 4f;

    /// <summary>k = distance from the previous dab / (diameter * referenceSpacing), clamped to 0..MaxStepFactor. 0 when the finger did not move.</summary>
    public static float StepFactor(float step, float diameter, float referenceSpacing)
    {
        float unit = MathF.Max(1f, diameter) * MathF.Max(0.01f, referenceSpacing);
        return Math.Clamp(step / unit, 0f, MaxStepFactor);
    }

    /// <summary>How much of the carried paint is put on the canvas pixel (0..1).</summary>
    public static float Deposit(float coverage, float strength, float k)
    {
        float c = Math.Clamp(coverage, 0f, 1f) * Math.Clamp(strength, 0f, 1f);
        if (k <= 0f || c <= 0f) return 0f;
        return 1f - MathF.Pow(1f - c, k);
    }

    /// <summary>How much of the canvas pixel is mixed into the carried paint (0..1).</summary>
    public static float Pickup(float coverage, float strength, float k)
    {
        float m = Math.Clamp(coverage, 0f, 1f);
        if (k <= 0f || m <= 0f) return 0f;
        return m * (1f - MathF.Pow(Math.Clamp(strength, 0f, 1f), k));
    }

    /// <summary>Linear mix of two premultiplied colors (correct for premultiplied data: color and alpha mix the same way).</summary>
    public static Vector4 Mix(Vector4 from, Vector4 to, float t) => from + (to - from) * t;
}

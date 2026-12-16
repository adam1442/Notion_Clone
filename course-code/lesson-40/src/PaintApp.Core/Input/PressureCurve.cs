namespace PaintApp.Core.Input;

/// <summary>Maps raw pressure to effective pressure: out = in^Gamma. Immutable on purpose (see Clone of BrushSettings).</summary>
public readonly record struct PressureCurve(float Gamma = 1f)
{
    public const float MinGamma = 0.1f;
    public const float MaxGamma = 4f;

    public float Apply(float pressure)
    {
        float p = Math.Clamp(pressure, 0f, 1f);
        float gamma = Math.Clamp(Gamma, MinGamma, MaxGamma);
        return MathF.Pow(p, gamma);
    }
}

using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>
/// One dynamic parameter: control source + response curve + minimum + jitter.
/// f = Min + (1 - Min) * curve(source) * (1 - Jitter * u), always within [Min, 1]. Our design, not Photoshop's internal formula.
/// Mutable (bound to the UI): owners must clone it in their own Clone().
/// </summary>
public sealed class DynamicValue
{
    public ControlSource Control { get; set; } = ControlSource.Off;

    /// <summary>Randomness, 0..1.</summary>
    public float Jitter
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    }

    /// <summary>Lower bound of the result, 0..1 (e.g. Minimum Diameter).</summary>
    public float Minimum
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    }

    /// <summary>For Control = Fade: number of dabs until the control reaches 0 (1..9999).</summary>
    public int FadeSteps
    {
        get;
        set => field = Math.Clamp(value, 1, 9999);
    } = 25;

    /// <summary>UI-friendly way to pick <see cref="Curve"/>. Setting <see cref="Curve"/> directly leaves this value stale.</summary>
    public CurvePreset CurvePreset
    {
        get;
        set
        {
            field = value;
            Curve = ResponseCurve.Preset(value);
        }
    }

    public ResponseCurve Curve { get; set; } = ResponseCurve.Linear;

    /// <summary>The multiplier f for this dab. <paramref name="channel"/> comes from <see cref="RandomChannel.Of"/>.</summary>
    public float Evaluate(in DabContext context, int channel)
    {
        float c = ControlOnly(in context, 1f);
        float u = Jitter > 0f ? context.Rand(channel) : 0f; // J = 0 draws nothing (and nothing else shifts: the RNG is stateless)
        return Minimum + (1f - Minimum) * c * (1f - Jitter * u);
    }

    /// <summary>curve(source) in 0..1, or <paramref name="whenOff"/> when Control is Off. For parameters that are not "multipliers" (angle).</summary>
    public float ControlOnly(in DabContext context, float whenOff) =>
        Control == ControlSource.Off ? whenOff : Curve.Evaluate(ControlSources.Read(Control, in context, FadeSteps));

    /// <summary>Jitter * (2u - 1), in [-Jitter, Jitter). Zero (and no random draw) when Jitter is 0.</summary>
    public float SignedJitter(in DabContext context, int channel) =>
        Jitter > 0f ? Jitter * context.RandSigned(channel) : 0f;

    /// <summary>Shallow copy is enough: <see cref="ResponseCurve"/> is immutable.</summary>
    public DynamicValue Clone() => (DynamicValue)MemberwiseClone();
}

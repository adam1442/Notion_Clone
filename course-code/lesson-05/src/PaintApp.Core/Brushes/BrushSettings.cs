using System.Numerics;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

public sealed class BrushSettings
{
    /// <summary>Diameter in canvas pixels at full pressure (>= 1).</summary>
    public float Diameter
    {
        get;
        set => field = Math.Max(1f, value);
    } = 24f;

    /// <summary>0 = fully soft, 1 = hard edge.</summary>
    public float Hardness
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 0.7f;

    /// <summary>Distance between dabs as a fraction of the diameter.</summary>
    public float Spacing
    {
        get;
        set => field = Math.Clamp(value, 0.01f, 2f);
    } = 0.15f;

    /// <summary>Straight (non-premultiplied) RGBA, each in 0..1.</summary>
    public Vector4 Color { get; set; } = new(0.08f, 0.08f, 0.10f, 1f);

    public BrushMode Mode { get; set; } = BrushMode.Paint;

    // ---- pressure dynamics (lesson 4) ----

    public bool PressureControlsSize { get; set; } = true;

    public float MinSizeFraction
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 0.15f;

    public PressureCurve PressureCurve { get; set; } = new(1f);

    public float DiameterAt(float pressure)
    {
        if (!PressureControlsSize) return Diameter;

        float t = PressureCurve.Apply(pressure);
        float fraction = MinSizeFraction + (1f - MinSizeFraction) * t;
        return MathF.Max(1f, Diameter * fraction);
    }

    // ---- opacity & flow (lesson 5) ----

    /// <summary>Cap for the whole stroke (applied when the stroke is committed).</summary>
    public float Opacity
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 1f;

    /// <summary>Paint deposited by each dab; overlapping dabs build up.</summary>
    public float Flow
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 1f;

    public bool PressureControlsFlow { get; set; }

    public float FlowAt(float pressure) =>
        PressureControlsFlow ? Flow * PressureCurve.Apply(pressure) : Flow;

    // ---- spacing ----

    public float SpacingInPixels => SpacingFor(Diameter);

    public float SpacingFor(float diameter) => MathF.Max(1f, diameter * Spacing);

    public BrushSettings Clone() => (BrushSettings)MemberwiseClone();
}

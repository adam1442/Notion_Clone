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

    /// <summary>Diameter fraction at zero pressure (0..1).</summary>
    public float MinSizeFraction
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 0.15f;

    /// <summary>A value type, so Clone() copies it and a running stroke cannot be affected by the UI.</summary>
    public PressureCurve PressureCurve { get; set; } = new(1f);

    public float DiameterAt(float pressure)
    {
        if (!PressureControlsSize) return Diameter;

        float t = PressureCurve.Apply(pressure);
        float fraction = MinSizeFraction + (1f - MinSizeFraction) * t;
        return MathF.Max(1f, Diameter * fraction);
    }

    /// <summary>Spacing in canvas pixels for the base diameter; never below 1 px.</summary>
    public float SpacingInPixels => SpacingFor(Diameter);

    /// <summary>Spacing for a dab of the given diameter; never below 1 px so loops always terminate.</summary>
    public float SpacingFor(float diameter) => MathF.Max(1f, diameter * Spacing);

    public BrushSettings Clone() => (BrushSettings)MemberwiseClone();
}

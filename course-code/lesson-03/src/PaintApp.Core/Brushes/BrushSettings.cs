using System.Numerics;

namespace PaintApp.Core.Brushes;

public sealed class BrushSettings
{
    /// <summary>Diameter in canvas pixels (>= 1).</summary>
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

    /// <summary>Spacing in canvas pixels; never below 1 px so loops always terminate.</summary>
    public float SpacingInPixels => MathF.Max(1f, Diameter * Spacing);

    /// <summary>Snapshot used by a stroke so UI changes cannot alter it mid-stroke.</summary>
    public BrushSettings Clone() => (BrushSettings)MemberwiseClone();
}

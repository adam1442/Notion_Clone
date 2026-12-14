using System.Numerics;
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>Color Dynamics, Order 500: per-dab color between foreground and background plus HSV jitter and purity.</summary>
public sealed class ColorDynamics : BrushParameter<ColorDynamics>
{
    private static readonly int MixChannel = RandomChannel.Of("color.fgbg");
    private static readonly int HueChannel = RandomChannel.Of("color.hue");
    private static readonly int SaturationChannel = RandomChannel.Of("color.saturation");
    private static readonly int BrightnessChannel = RandomChannel.Of("color.brightness");

    public override int Order => 500;

    /// <summary>Background color (straight RGB 0..1). The foreground is the brush color.</summary>
    public Vector3 Background { get; set; } = Vector3.One;

    public float BackgroundR { get => Background.X; set => Background = new Vector3(Math.Clamp(value, 0f, 1f), Background.Y, Background.Z); }

    public float BackgroundG { get => Background.Y; set => Background = new Vector3(Background.X, Math.Clamp(value, 0f, 1f), Background.Z); }

    public float BackgroundB { get => Background.Z; set => Background = new Vector3(Background.X, Background.Y, Math.Clamp(value, 0f, 1f)); }

    /// <summary>f = share of the foreground (1 = pure foreground). Jitter = Foreground/Background Jitter; Minimum = smallest foreground share.</summary>
    public DynamicValue ForegroundBackground { get; private set; } = new();

    /// <summary>Hue jitter as a fraction of the wheel (1 = +-180 degrees).</summary>
    public float HueJitter { get; set => field = Math.Clamp(value, 0f, 1f); }

    public float SaturationJitter { get; set => field = Math.Clamp(value, 0f, 1f); }

    public float BrightnessJitter { get; set => field = Math.Clamp(value, 0f, 1f); }

    /// <summary>-1 = grayscale, 0 = unchanged, +1 = fully saturated.</summary>
    public float Purity { get; set => field = Math.Clamp(value, -1f, 1f); }

    /// <summary>true: a new random color for every dab; false: one random color for the whole stroke.</summary>
    public bool PerTip { get; set; } = true;

    public override ColorDynamics Clone()
    {
        ColorDynamics copy = base.Clone();
        copy.ForegroundBackground = ForegroundBackground.Clone();
        return copy;
    }

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        // Per stroke: draw every random number as if this were dab 0 (copy 0). Still seeded, still repeatable.
        DabContext c = PerTip ? context : context with { Index = 0, Copy = 0 };

        float foregroundShare = ForegroundBackground.Evaluate(in c, MixChannel);
        Vector3 rgb = Vector3.Lerp(Background, dab.Color, foregroundShare);

        if (HueJitter > 0f || SaturationJitter > 0f || BrightnessJitter > 0f || Purity != 0f)
        {
            Vector3 hsv = ColorMath.RgbToHsv(rgb);
            if (HueJitter > 0f) hsv.X += HueJitter * 0.5f * c.RandSigned(HueChannel);
            if (SaturationJitter > 0f) hsv.Y = Math.Clamp(hsv.Y + SaturationJitter * c.RandSigned(SaturationChannel), 0f, 1f);
            if (BrightnessJitter > 0f) hsv.Z = Math.Clamp(hsv.Z + BrightnessJitter * c.RandSigned(BrightnessChannel), 0f, 1f);

            hsv.Y = Purity >= 0f ? hsv.Y + (1f - hsv.Y) * Purity : hsv.Y * (1f + Purity);
            rgb = ColorMath.HsvToRgb(hsv);
        }

        dab.Color = rgb;
    }
}

using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Tip;

public enum TipKind
{
    Round = 0,
    Square = 1,
    Image = 2,
}

public enum PathInterpolation
{
    /// <summary>Straight segments between pen samples.</summary>
    Linear,

    /// <summary>Causal Hermite curve through the samples (no latency).</summary>
    Smooth,
}

/// <summary>Base shape of the brush tip. Order 100: runs before every dynamics stage. Hardness, size and spacing live on BrushSettings.</summary>
public sealed class TipShape : BrushParameter<TipShape>
{
    public const float DegreesToRadians = MathF.PI / 180f;

    public override int Order => 100;

    /// <summary>The tip is always part of a brush, so this group starts enabled.</summary>
    public override bool Enabled { get; set; } = true;

    public TipKind Kind { get; set; } = TipKind.Round;

    /// <summary>Minor/major axis ratio, 0.01..1.</summary>
    public float Roundness
    {
        get;
        set => field = Math.Clamp(value, 0.01f, 1f);
    } = 1f;

    /// <summary>Base rotation in degrees (clockwise on screen). The UI shows degrees; Dab stores radians.</summary>
    public float AngleDegrees { get; set; }

    public bool FlipX { get; set; }

    public bool FlipY { get; set; }

    /// <summary>Used when Kind is Image. Immutable, so a shallow Clone is enough.</summary>
    public TipMask? Image { get; set; }

    public PathInterpolation Interpolation { get; set; } = PathInterpolation.Linear;

    /// <summary>Checkbox-friendly view of <see cref="Interpolation"/>.</summary>
    public bool SmoothPath
    {
        get => Interpolation == PathInterpolation.Smooth;
        set => Interpolation = value ? PathInterpolation.Smooth : PathInterpolation.Linear;
    }

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        dab.Angle += AngleDegrees * DegreesToRadians;
        dab.Roundness *= Roundness;
        dab.FlipX ^= FlipX;
        dab.FlipY ^= FlipY;
    }
}

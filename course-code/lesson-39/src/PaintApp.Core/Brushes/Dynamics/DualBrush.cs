using PaintApp.Core.Brushes.Dual;
using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>
/// Dual Brush, Order 700: a second round tip, as a lattice of stamps, that cuts the primary tip (mode, size, spacing, scatter, count).
/// This parameter only gives each dab a seed; the mask itself is computed per pixel (<see cref="DualMath"/> on CPU, same code in the shader).
/// </summary>
public sealed class DualBrush : BrushParameter<DualBrush>
{
    private static readonly int SeedChannel = RandomChannel.Of("dual.seed");

    public override int Order => 700;

    public DualMode Mode { get; set; }

    /// <summary>Stamp diameter as a fraction of the primary diameter, 0.02 .. 1.</summary>
    public float Size { get; set => field = Math.Clamp(value, 0.02f, 1f); } = 0.25f;

    /// <summary>Distance between stamp cells as a fraction of the stamp diameter, 0.5 .. 4 (see <see cref="DualMath.MinSpacing"/>).</summary>
    public float Spacing { get; set => field = Math.Clamp(value, DualMath.MinSpacing, 4f); } = 1f;

    /// <summary>0 = stamps on a regular grid, 1 = anywhere inside their cell.</summary>
    public float Scatter { get; set => field = Math.Clamp(value, 0f, 1f); } = 1f;

    /// <summary>Stamps per cell, 1 .. 4.</summary>
    public int Count { get; set => field = Math.Clamp(value, 1, 4); } = 1;

    public float Hardness { get; set => field = Math.Clamp(value, 0f, 1f); } = 0.8f;

    /// <summary>true: every dab gets its own random lattice that moves with the dab (grain washes out when dabs overlap).
    /// false: one lattice for the whole stroke, fixed on the canvas.</summary>
    public bool PerTip { get; set; }

    public DualParams ToParams() => new(Size, Spacing, Scatter, Count, Hardness, Mode, PerTip);

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        // Per stroke: draw as dab 0 (like ColorDynamics.PerTip=false). The seed is k / 2^24, exact in float32.
        DabContext c = PerTip ? context : context with { Index = 0, Copy = 0 };
        dab.DualSeed = MathF.Floor(c.Rand(SeedChannel) * 16777216f) / 16777216f;
    }
}

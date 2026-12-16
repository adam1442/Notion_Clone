using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>
/// Build-up (airbrush), our design: while the pointer stays still, the brush keeps stamping at <see cref="Rate"/> dabs per second after
/// <see cref="Delay"/> seconds. It is an <see cref="IHeldDabSource"/>: <see cref="StrokeSession.Tick"/> asks it for dabs.
/// Only visible when Flow &lt; 1 (otherwise the first dab already saturates). No per-dab effect.
/// </summary>
public sealed class BuildUp : BrushParameter<BuildUp>, IHeldDabSource
{
    public override int Order => 900;

    /// <summary>Dabs per second, 1..60.</summary>
    public float Rate { get; set => field = Math.Clamp(value, 1f, 60f); } = 12f;

    /// <summary>Seconds of stillness before the first held dab, 0..2.</summary>
    public float Delay { get; set => field = Math.Clamp(value, 0f, 2f); } = 0.1f;

    public float RatePerSecond => Rate;

    public float DelaySeconds => Delay;

    public override void Apply(ref DabDraft dab, in DabContext context) { }
}

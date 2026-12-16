using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>
/// Noise, Order 650: gives every dab its own grain seed; the pixel math is <see cref="Patterns.NoiseMath"/> (shader and CPU reference).
/// Unlike Texture, the grain is not fixed to the canvas: each dab has a different pattern, so very small spacing averages it away.
/// </summary>
public sealed class NoiseBrush : BrushParameter<NoiseBrush>
{
    private static readonly int SeedChannel = RandomChannel.Of("noise.seed");

    public override int Order => 650;

    /// <summary>0..1: the largest alpha change at a pixel that is half covered.</summary>
    public float Amount { get; set => field = Math.Clamp(value, 0f, 1f); } = 0.5f;

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        if (Amount > 0f) dab.NoiseSeed = context.Rand(SeedChannel);
    }
}

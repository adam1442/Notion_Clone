using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Compositing;

namespace PaintApp.Core.Brushes.Finish;

/// <summary>
/// The brush's own blend mode (Order 950): how the FINISHED stroke is combined with the pixels of the active layer.
/// It is a stroke-level setting, not a per-dab one, so <see cref="Apply"/> does nothing (like <c>WetEdges</c>): the commit step reads
/// it with <see cref="ModeOf"/>. Being a normal parameter it is saved in presets automatically (no change in the preset code).
/// Erase mode ignores it: erasing has no "color" to blend.
/// </summary>
public sealed class StrokeBlend : BrushParameter<StrokeBlend>
{
    public override int Order => 950;

    public BlendMode Mode { get; set; } = BlendMode.Normal;

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        // intentionally empty: stroke-level parameter
    }

    /// <summary>Normal when the group is missing or disabled.</summary>
    public static BlendMode ModeOf(BrushSettings brush) =>
        brush.Parameters.TryGet<StrokeBlend>() is { Enabled: true } blend ? blend.Mode : BlendMode.Normal;
}

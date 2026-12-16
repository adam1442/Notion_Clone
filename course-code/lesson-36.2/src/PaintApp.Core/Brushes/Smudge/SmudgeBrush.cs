using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Smudge;

/// <summary>
/// Smudge (lesson 20), Order 950. Unlike every earlier parameter it does NOT edit the dab: a smudge changes pixels that are already
/// on the layer, so its effect is not a property of one dab. This class only carries the settings (they are saved in presets for free:
/// <c>ParameterRegistry</c> finds every public IBrushParameter by scanning the assembly) and <see cref="SmudgeEngine"/> reads them.
/// A brush is a smudge brush when this group is enabled (see <see cref="IsActive"/>); the Photoshop manual also stores the tool
/// settings with the brush (an unverified description, see the lesson's resources).
/// </summary>
public sealed class SmudgeBrush : BrushParameter<SmudgeBrush>
{
    public override int Order => 950;

    /// <summary>
    /// 0..1: how much of the carried paint survives each reference step (see <see cref="SmudgeMath"/>).
    /// 0 = no smudge, 1 = the paint picked up at the start of the stroke is dragged along for ever.
    /// It is multiplied by the dab Flow, so pressure and Transfer flow jitter work on smudge brushes without any new code.
    /// </summary>
    public float Strength { get; set => field = Math.Clamp(value, 0f, 1f); } = 0.6f;

    /// <summary>True: the stroke starts with the brush color on the finger. False: it starts with the pixels under the first dab.</summary>
    public bool FingerPainting { get; set; }

    /// <summary>
    /// The spacing (fraction of the diameter) at which <see cref="Strength"/> is defined. Dabs closer or farther apart than this are
    /// compensated, so changing the Spacing slider does not change how far the paint is dragged (our design).
    /// </summary>
    public float ReferenceSpacing { get; set => field = Math.Clamp(value, 0.01f, 1f); } = 0.1f;

    /// <summary>Nothing to do per dab; see the class summary.</summary>
    public override void Apply(ref DabDraft dab, in DabContext context)
    {
    }

    /// <summary>True when strokes of this brush must go through <see cref="SmudgeEngine"/> instead of the stroke buffer.</summary>
    public static bool IsActive(BrushSettings brush) => brush.Parameters.TryGet<SmudgeBrush>() is { Enabled: true };
}

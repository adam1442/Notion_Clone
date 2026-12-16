using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>
/// Transfer, Order 400: Flow Jitter multiplies the dab flow (paint builds up faster or slower);
/// Opacity Jitter sets a per-dab ceiling on the alpha of the pixels the dab owns.
/// Both use <see cref="DynamicValue"/>: f = Min + (1 - Min) * curve(source) * (1 - Jitter * u). Our design, not Photoshop's formula.
/// </summary>
public sealed class TransferDynamics : BrushParameter<TransferDynamics>
{
    private static readonly int FlowChannel = RandomChannel.Of("transfer.flow");
    private static readonly int OpacityChannel = RandomChannel.Of("transfer.opacity");

    public override int Order => 400;

    /// <summary>Flow multiplier. Minimum = "Minimum Flow".</summary>
    public DynamicValue Flow { get; private set; } = new();

    /// <summary>Opacity ceiling of the dab. Minimum = "Minimum Opacity".</summary>
    public DynamicValue Opacity { get; private set; } = new();

    public override TransferDynamics Clone()
    {
        TransferDynamics copy = base.Clone();
        copy.Flow = Flow.Clone();
        copy.Opacity = Opacity.Clone();
        return copy;
    }

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        dab.Flow *= Flow.Evaluate(in context, FlowChannel);
        dab.Opacity *= Opacity.Evaluate(in context, OpacityChannel);
    }
}

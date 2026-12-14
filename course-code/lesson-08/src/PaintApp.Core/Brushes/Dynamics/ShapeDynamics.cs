using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>Shape Dynamics, Order 200: runs after the tip. Version 1 of lesson 8 has Size only.</summary>
public sealed class ShapeDynamics : BrushParameter<ShapeDynamics>
{
    private static readonly int SizeChannel = RandomChannel.Of("shape.size");

    public override int Order => 200;

    /// <summary>Size multiplier. <see cref="DynamicValue.Minimum"/> is the "Minimum Diameter" (fraction of the base diameter).</summary>
    public DynamicValue Size { get; private set; } = new();

    public override ShapeDynamics Clone()
    {
        ShapeDynamics copy = base.Clone();
        copy.Size = Size.Clone();
        return copy;
    }

    public override void Apply(ref DabDraft dab, in DabContext context) =>
        dab.Diameter *= Size.Evaluate(in context, SizeChannel);
}

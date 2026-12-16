using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>Shape Dynamics, Order 200: runs after the tip. Size, angle, roundness and flip jitter.</summary>
public sealed class ShapeDynamics : BrushParameter<ShapeDynamics>
{
    private static readonly int SizeChannel = RandomChannel.Of("shape.size");
    private static readonly int AngleChannel = RandomChannel.Of("shape.angle");
    private static readonly int RoundnessChannel = RandomChannel.Of("shape.roundness");
    private static readonly int FlipXChannel = RandomChannel.Of("shape.flipx");
    private static readonly int FlipYChannel = RandomChannel.Of("shape.flipy");

    public override int Order => 200;

    /// <summary>Size multiplier. <see cref="DynamicValue.Minimum"/> is the "Minimum Diameter" (fraction of the base diameter).</summary>
    public DynamicValue Size { get; private set; } = new();

    /// <summary>Angle: control maps 0..1 to 0..360 degrees; Jitter is a fraction of the full circle (+-J*180 degrees). Minimum is unused.</summary>
    public DynamicValue Angle { get; private set; } = new();

    /// <summary>Roundness multiplier. <see cref="DynamicValue.Minimum"/> is the "Minimum Roundness".</summary>
    public DynamicValue Roundness { get; private set; } = new() { Minimum = 0.01f };

    public bool FlipXJitter { get; set; }

    public bool FlipYJitter { get; set; }

    public override ShapeDynamics Clone()
    {
        ShapeDynamics copy = base.Clone();
        copy.Size = Size.Clone();
        copy.Angle = Angle.Clone();
        copy.Roundness = Roundness.Clone();
        return copy;
    }

    public override void Apply(ref DabDraft dab, in DabContext context)
    {
        dab.Diameter *= Size.Evaluate(in context, SizeChannel);

        dab.Angle += MathF.Tau * Angle.ControlOnly(in context, 0f)
                   + MathF.PI * Angle.SignedJitter(in context, AngleChannel);

        dab.Roundness *= Roundness.Evaluate(in context, RoundnessChannel);

        if (FlipXJitter && context.Rand(FlipXChannel) < 0.5f) dab.FlipX = !dab.FlipX;
        if (FlipYJitter && context.Rand(FlipYChannel) < 0.5f) dab.FlipY = !dab.FlipY;
    }
}

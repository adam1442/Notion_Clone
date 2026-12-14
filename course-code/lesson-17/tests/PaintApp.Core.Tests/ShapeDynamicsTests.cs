using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class ShapeDynamicsTests
{
    private static DabContext Ctx(float pressure = 1f, float direction = 0f, long index = 0, ulong seed = 1) =>
        new(new StrokePoint(Vector2.Zero, pressure), direction, 0f, index, new DabRandom(seed));

    private static DabDraft Apply(ShapeDynamics sd, DabContext c, float angle = 0f, float roundness = 1f)
    {
        var draft = new DabDraft(Vector2.Zero, 20f, 1f) { Angle = angle, Roundness = roundness };
        sd.Apply(ref draft, in c);
        return draft;
    }

    private static ShapeDynamics On() => new() { Enabled = true };

    [Fact]
    public void DefaultsChangeNothing()
    {
        DabDraft d = Apply(On(), Ctx(pressure: 0.3f), angle: 0.4f, roundness: 0.8f);
        Assert.Equal(20f, d.Diameter, 1e-5f);
        Assert.Equal(0.4f, d.Angle, 1e-5f);
        Assert.Equal(0.8f, d.Roundness, 1e-5f);
        Assert.False(d.FlipX || d.FlipY);
    }

    [Fact]
    public void AngleControlledByDirection_FollowsTheDirectionOfTravel()
    {
        ShapeDynamics sd = On();
        sd.Angle.Control = ControlSource.Direction;
        Assert.Equal(MathF.PI / 2f, Apply(sd, Ctx(direction: MathF.PI / 2f)).Angle, 1e-4f);
        Assert.Equal(0.5f + MathF.PI, Apply(sd, Ctx(direction: MathF.PI), angle: 0.5f).Angle, 1e-4f); // added to the tip angle
    }

    [Fact]
    public void AngleJitter_IsSymmetric_AndFullJitterCoversTheCircle()
    {
        ShapeDynamics half = On();
        half.Angle.Jitter = 0.5f;
        ShapeDynamics full = On();
        full.Angle.Jitter = 1f;

        double sum = 0;
        float min = 0, max = 0;
        for (int i = 0; i < 5000; i++)
        {
            float a = Apply(half, Ctx(index: i)).Angle;
            Assert.InRange(a, -MathF.PI / 2f, MathF.PI / 2f);
            sum += a;
            float f = Apply(full, Ctx(index: i)).Angle;
            min = MathF.Min(min, f);
            max = MathF.Max(max, f);
        }
        Assert.InRange(sum / 5000, -0.05, 0.05);   // sd of the mean ~0.013
        Assert.True(min < -3f && max > 3f);
    }

    [Fact]
    public void RoundnessControlledByPressure_MultipliesTheTipRoundness()
    {
        ShapeDynamics sd = On();
        sd.Roundness.Control = ControlSource.Pressure;
        sd.Roundness.Minimum = 0.2f;

        Assert.Equal(0.2f, Apply(sd, Ctx(pressure: 0f)).Roundness, 1e-5f);
        Assert.Equal(1f, Apply(sd, Ctx(pressure: 1f)).Roundness, 1e-5f);
        Assert.Equal(0.5f, Apply(sd, Ctx(pressure: 1f), roundness: 0.5f).Roundness, 1e-5f);
    }

    [Fact]
    public void RoundnessJitter_StaysAboveMinimumRoundness()
    {
        ShapeDynamics sd = On();
        sd.Roundness.Jitter = 1f;
        sd.Roundness.Minimum = 0.3f;
        for (int i = 0; i < 2000; i++) Assert.InRange(Apply(sd, Ctx(index: i)).Roundness, 0.3f - 1e-5f, 1f);
    }

    [Fact]
    public void FlipJitter_FlipsAboutHalfOfTheDabs_AndXorsWithTheTip()
    {
        ShapeDynamics sd = On();
        sd.FlipXJitter = true;
        int flipped = 0, flippedBack = 0;
        for (int i = 0; i < 4000; i++)
        {
            var d = new DabDraft(Vector2.Zero, 20f, 1f);
            var c = Ctx(index: i);
            sd.Apply(ref d, in c);
            if (d.FlipX) flipped++;
            Assert.False(d.FlipY);

            var d2 = new DabDraft(Vector2.Zero, 20f, 1f) { FlipX = true };
            sd.Apply(ref d2, in c);
            if (!d2.FlipX) flippedBack++;
        }
        Assert.InRange(flipped / 4000.0, 0.47, 0.53);
        Assert.Equal(flipped, flippedBack);        // tip flip XOR jitter flip
    }

    [Fact]
    public void Channels_AreIndependent_JitterOfOneParameterDoesNotMoveTheOthers()
    {
        ShapeDynamics sizeOnly = On();
        sizeOnly.Size.Jitter = 0.7f;
        ShapeDynamics everything = On();
        everything.Size.Jitter = 0.7f;
        everything.Angle.Jitter = 1f;
        everything.Roundness.Jitter = 1f;
        everything.FlipXJitter = true;

        for (int i = 0; i < 200; i++)
            Assert.Equal(Apply(sizeOnly, Ctx(index: i)).Diameter, Apply(everything, Ctx(index: i)).Diameter);
    }

    [Fact]
    public void Clone_CopiesAllDynamicValues()
    {
        ShapeDynamics a = On();
        ShapeDynamics b = a.Clone();
        b.Angle.Jitter = 0.4f;
        b.Roundness.Jitter = 0.4f;
        Assert.Equal(0f, a.Angle.Jitter);
        Assert.Equal(0f, a.Roundness.Jitter);
    }

    [Fact]
    public void AngleLerp_TakesTheShortestArc()
    {
        float a = 350f * MathF.PI / 180f;
        float b = 10f * MathF.PI / 180f;
        float mid = AngleMath.Lerp(a, b, 0.5f);
        Assert.Equal(1f, MathF.Cos(mid), 1e-5f);                 // 360 degrees == 0
        Assert.Equal(0f, MathF.Sin(mid), 1e-5f);
        Assert.Equal(20f * MathF.PI / 180f, AngleMath.Lerp(a, b, 1f) - a, 1e-5f);   // +20 degrees, not -340
        Assert.Equal(-20f * MathF.PI / 180f, AngleMath.Lerp(b, a, 1f) - b, 1e-5f);  // and back the short way
    }

    [Fact]
    public void Interpolator_UsesTheShortestRotationArc()
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f };
        var seen = new List<float>();
        var probe = new RotationProbe(seen) { Enabled = true };
        brush.Parameters.Set(probe);

        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(new StrokePoint(Vector2.Zero, 1f, 0f, 350f * MathF.PI / 180f), brush, dabs, 1);
        stroke.Extend(new StrokePoint(new Vector2(20, 0), 1f, 0f, 370f * MathF.PI / 180f), brush, dabs);

        // 350 -> 370 degrees: halfway is 360 degrees (cos = 1), not 180 degrees
        float mid = seen[seen.Count / 2];
        Assert.Equal(1f, MathF.Cos(mid), 1e-3f);
    }

    private sealed class RotationProbe(List<float> seen) : BrushParameter<RotationProbe>
    {
        public RotationProbe() : this([]) { }
        public override int Order => 100;
        public override void Apply(ref DabDraft dab, in DabContext context) => seen.Add(context.Point.Rotation);
    }
}

using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class DynamicValueTests
{
    private static readonly int Channel = RandomChannel.Of("test.dynamic");

    private static DabContext Ctx(float pressure = 1f, float tilt = 0f, float rotation = 0f, float direction = 0f, long index = 0, ulong seed = 1) =>
        new(new StrokePoint(Vector2.Zero, pressure, tilt, rotation), direction, 0f, index, new DabRandom(seed));

    private static float Eval(DynamicValue v, DabContext c) => v.Evaluate(in c, Channel);

    [Fact]
    public void Off_WithoutJitter_IsFullEffect() => Assert.Equal(1f, Eval(new DynamicValue(), Ctx(pressure: 0.1f)), 1e-6f);

    [Fact]
    public void Pressure_MapsBetweenMinimumAndOne()
    {
        var v = new DynamicValue { Control = ControlSource.Pressure, Minimum = 0.2f };
        Assert.Equal(0.2f, Eval(v, Ctx(pressure: 0f)), 1e-6f);
        Assert.Equal(0.6f, Eval(v, Ctx(pressure: 0.5f)), 1e-6f);
        Assert.Equal(1f, Eval(v, Ctx(pressure: 1f)), 1e-6f);
    }

    [Fact]
    public void Curve_ShapesTheControl()
    {
        var v = new DynamicValue { Control = ControlSource.Pressure, Minimum = 0.2f, CurvePreset = CurvePreset.EaseIn };
        Assert.Equal(0.2f + 0.8f * 0.25f, Eval(v, Ctx(pressure: 0.5f)), 1e-4f);
    }

    [Fact]
    public void Fade_GoesFromOneToMinimumOverTheGivenNumberOfDabs()
    {
        var v = new DynamicValue { Control = ControlSource.Fade, FadeSteps = 10, Minimum = 0.1f };
        Assert.Equal(1f, Eval(v, Ctx(index: 0)), 1e-6f);
        Assert.Equal(0.55f, Eval(v, Ctx(index: 5)), 1e-5f);
        Assert.Equal(0.1f, Eval(v, Ctx(index: 10)), 1e-6f);
        Assert.Equal(0.1f, Eval(v, Ctx(index: 500)), 1e-6f);
    }

    [Fact]
    public void Tilt_Direction_AndRotation_AreNormalizedToUnitRange()
    {
        Assert.Equal(0.3f, Eval(new DynamicValue { Control = ControlSource.Tilt }, Ctx(tilt: 0.3f)), 1e-6f);
        Assert.Equal(0.5f, Eval(new DynamicValue { Control = ControlSource.Direction }, Ctx(direction: MathF.PI)), 1e-5f);
        Assert.Equal(0.75f, Eval(new DynamicValue { Control = ControlSource.PenRotation }, Ctx(rotation: -MathF.PI / 2f)), 1e-5f);
    }

    [Fact]
    public void Jitter_StaysWithinBounds_AndNeverGoesBelowMinimum()
    {
        var v = new DynamicValue { Jitter = 0.5f, Minimum = 0.3f };
        for (int i = 0; i < 2000; i++)
        {
            float f = Eval(v, Ctx(index: i));
            Assert.InRange(f, 0.3f + 0.7f * 0.5f - 1e-5f, 1f); // [Min + (1-Min)(1-J), 1]
        }
    }

    [Fact]
    public void FullJitter_HasMeanOneHalf_AndIsRepeatable()
    {
        var v = new DynamicValue { Jitter = 1f };
        double sum = 0;
        for (int i = 0; i < 20000; i++) sum += Eval(v, Ctx(index: i, seed: 5));
        Assert.InRange(sum / 20000, 0.49, 0.51);
        Assert.Equal(Eval(v, Ctx(index: 77, seed: 5)), Eval(v, Ctx(index: 77, seed: 5)));
        Assert.NotEqual(Eval(v, Ctx(index: 77, seed: 5)), Eval(v, Ctx(index: 77, seed: 6)));
    }

    [Fact]
    public void Properties_AreClamped()
    {
        var v = new DynamicValue { Jitter = 4f, Minimum = -1f, FadeSteps = 0 };
        Assert.Equal(1f, v.Jitter);
        Assert.Equal(0f, v.Minimum);
        Assert.Equal(1, v.FadeSteps);
    }

    [Fact]
    public void ShapeDynamics_ScalesTheDiameter_AndSpacingFollows()
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f, PressureControlsSize = false };
        ShapeDynamics sd = brush.Get<ShapeDynamics>();
        sd.Enabled = true;
        sd.Size.Control = ControlSource.Fade;
        sd.Size.FadeSteps = 4;
        sd.Size.Minimum = 0.25f;

        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(Vector2.Zero, brush, dabs, 1);
        stroke.Extend(new Vector2(60, 0), brush, dabs);

        Assert.Equal(20f, dabs[0].Diameter, 1e-4f);                 // index 0: f = 1
        Assert.Equal(16.25f, dabs[1].Diameter, 1e-4f);              // index 1: c = 0.75, f = 0.25 + 0.75 * 0.75 = 0.8125
    }

    [Fact]
    public void ShapeDynamics_Clone_DoesNotShareTheDynamicValue()
    {
        var a = new ShapeDynamics();
        ShapeDynamics b = a.Clone();
        b.Size.Jitter = 0.9f;
        Assert.Equal(0f, a.Size.Jitter);
    }
}

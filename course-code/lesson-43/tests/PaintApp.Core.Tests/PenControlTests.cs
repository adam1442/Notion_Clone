using System.Globalization;
using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Input;
using PaintApp.Core.Presets;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 43: the wheel channel, Initial Direction, the control-source table, and the pen sample.</summary>
public class PenControlTests
{
    private static DabContext Ctx(
        float pressure = 1f, float tilt = 0f, float rotation = 0f, float wheel = 1f,
        float direction = 0f, float initial = 0f, long index = 0, ulong seed = 1) =>
        new(new StrokePoint(Vector2.Zero, pressure, tilt, rotation, wheel), direction, 0f, index, new DabRandom(seed), InitialDirection: initial);

    /// <summary>The closed switch of lesson 8, kept here as the oracle the table must agree with.</summary>
    private static float OldSwitch(ControlSource source, in DabContext c, int fadeSteps) => source switch
    {
        ControlSource.Pressure => Math.Clamp(c.Point.Pressure, 0f, 1f),
        ControlSource.Tilt => Math.Clamp(c.Point.Tilt, 0f, 1f),
        ControlSource.PenRotation => ControlSources.Wrap01(c.Point.Rotation / MathF.Tau),
        ControlSource.Direction => ControlSources.Wrap01(c.Direction / MathF.Tau),
        ControlSource.Fade => 1f - Math.Clamp(c.Index / (float)Math.Max(1, fadeSteps), 0f, 1f),
        _ => 1f,
    };

    private static float Read(ControlSource s, DabContext c, int fade = 25) => ControlSources.Read(s, in c, fade);

    // ---- StrokePoint and PenSample ----

    [Fact]
    public void StrokePoint_OldCallsStillCompile_AndTheWheelDefaultsToFullEffect()
    {
        var p = new StrokePoint(new Vector2(1, 2), 0.5f, 0.25f, 1f);
        Assert.Equal(1f, p.Wheel);
        Assert.Equal(1f, new StrokePoint(Vector2.Zero).Wheel);
    }

    [Fact]
    public void PenSample_Mouse_IsTheMouseValuesOfEveryChannel() =>
        Assert.Equal(new PenSample(1f, 0f, 0f, 1f), PenSample.Mouse);

    [Theory]
    [InlineData(2f, 1f)]
    [InlineData(-1f, 0f)]
    [InlineData(0.4f, 0.4f)]
    [InlineData(float.NaN, 1f)]
    [InlineData(float.PositiveInfinity, 1f)]
    public void Sanitized_ClampsPressureAndWheel_AndFallsBackOnNaN(float input, float expected)
    {
        PenSample s = new PenSample(input, 0f, 0f, input).Sanitized();
        Assert.Equal(expected, s.Pressure);
        Assert.Equal(expected, s.Wheel);
    }

    [Theory]
    [InlineData(float.NaN, 0f)]
    [InlineData(-5f, 0f)]
    [InlineData(7f, 1f)]
    public void Sanitized_ClampsTilt_AndNaNMeansUpright(float input, float expected)
    {
        float tilt = new PenSample(1f, input).Sanitized().Tilt;
        Assert.Equal(float.IsNaN(input) ? 0f : expected, tilt);
    }

    [Fact]
    public void Sanitized_WrapsRotationIntoOneTurn()
    {
        Assert.Equal(3f * MathF.PI / 2f, new PenSample(Rotation: -MathF.PI / 2f).Sanitized().Rotation, 1e-5f);
        Assert.Equal(0f, new PenSample(Rotation: MathF.Tau).Sanitized().Rotation, 1e-5f);
        Assert.Equal(1f, new PenSample(Rotation: 1f + 3f * MathF.Tau).Sanitized().Rotation, 1e-4f);
        Assert.Equal(0f, new PenSample(Rotation: float.NaN).Sanitized().Rotation);
        float tiny = new PenSample(Rotation: -1e-9f).Sanitized().Rotation;   // must stay inside [0, 2π): -1e-9 + 2π rounds to exactly 2π in float
        Assert.InRange(tiny, 0f, MathF.Tau - 1e-6f);
    }

    [Fact]
    public void ToPoint_CarriesEveryChannel()
    {
        StrokePoint p = new PenSample(0.2f, 0.3f, 0.4f, 0.5f).ToPoint(new Vector2(7, 8));
        Assert.Equal(new StrokePoint(new Vector2(7, 8), 0.2f, 0.3f, 0.4f, 0.5f), p);
    }

    [Fact]
    public void Readout_DoesNotDependOnTheCulture()
    {
        CultureInfo before = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new CultureInfo("de-DE");   // decimal comma
            Assert.Equal("pen  P 0.50  T 0.25  R 180°  W 0.00", PenReadout.Format(new PenSample(0.5f, 0.25f, MathF.PI, 0f), "pen"));
            Assert.Equal("mouse  P 1.00  T 0.00  R 0°  W 1.00", PenReadout.Format(PenSample.Mouse, "mouse"));
        }
        finally { CultureInfo.CurrentCulture = before; }
    }

    // ---- InitialDirectionTracker ----

    [Fact]
    public void Tracker_FollowsTheLatestSegmentUntilItLocks_ThenFreezes()
    {
        var t = new InitialDirectionTracker();
        Assert.False(t.IsLocked);
        Assert.Equal(0f, t.Direction);
        t.Observe(0.5f, 2f);
        Assert.Equal(0.5f, t.Direction);
        Assert.False(t.IsLocked);
        t.Observe(1.5f, 3.99f);
        Assert.Equal(1.5f, t.Direction);
        Assert.False(t.IsLocked);
        t.Observe(2.5f, InitialDirectionTracker.LockDistance);   // exactly the lock distance locks
        Assert.Equal(2.5f, t.Direction);
        Assert.True(t.IsLocked);
        t.Observe(-1f, 99f);
        Assert.Equal(2.5f, t.Direction);
    }

    [Fact]
    public void Tracker_Reset_ForgetsEverything()
    {
        var t = new InitialDirectionTracker();
        t.Observe(1f, 10f);
        t.Reset();
        Assert.False(t.IsLocked);
        Assert.Equal(0f, t.Direction);
        t.Observe(2f, 1f);
        Assert.Equal(2f, t.Direction);
    }

    // ---- control sources ----

    [Theory]
    [InlineData(1, 0.3f, 0.7f, 5.5f, 2.0f, 7, 25)]
    [InlineData(2, 0f, 1f, -1.0f, -3.0f, 0, 1)]
    [InlineData(3, 1f, 0f, 20f, 6.0f, 100, 25)]
    [InlineData(4, 0.5f, 0.5f, 0f, 0f, 24, 25)]
    [InlineData(5, 0.9f, 0.1f, 3f, -7f, 25, 25)]
    [InlineData(0, 0.9f, 0.1f, 3f, -7f, 3, 25)]
    public void TheTable_AgreesWithTheOldSwitch_ForTheSixOldSources(int id, float pressure, float tilt, float rotation, float direction, long index, int fade)
    {
        DabContext c = Ctx(pressure, tilt, rotation, direction: direction, index: index);
        var source = (ControlSource)id;
        Assert.Equal(OldSwitch(source, c, fade), Read(source, c, fade));
    }

    [Fact]
    public void TheTable_AgreesWithTheOldSwitch_OnManyRandomContexts()
    {
        var rng = new Random(43);
        ControlSource[] old = [ControlSource.Off, ControlSource.Pressure, ControlSource.Tilt, ControlSource.PenRotation, ControlSource.Direction, ControlSource.Fade];
        for (int i = 0; i < 2000; i++)
        {
            DabContext c = Ctx((float)rng.NextDouble() * 1.4f - 0.2f, (float)rng.NextDouble() * 1.4f - 0.2f, (float)(rng.NextDouble() * 30 - 15),
                direction: (float)(rng.NextDouble() * 20 - 10), index: rng.Next(0, 200));
            int fade = rng.Next(1, 60);
            foreach (ControlSource s in old) Assert.Equal(OldSwitch(s, c, fade), Read(s, c, fade));
        }
    }

    [Fact]
    public void InitialDirection_MapsTheAngleToTheUnitInterval_AndWraps()
    {
        Assert.Equal(0.25f, Read(ControlSource.InitialDirection, Ctx(initial: MathF.PI / 2f)), 1e-6f);
        Assert.Equal(0.75f, Read(ControlSource.InitialDirection, Ctx(initial: -MathF.PI / 2f)), 1e-6f);
        Assert.Equal(0f, Read(ControlSource.InitialDirection, Ctx(initial: 0f)));
        Assert.Equal(0f, Read(ControlSource.InitialDirection, Ctx(direction: 2f, initial: 0f)));   // not the current direction
    }

    [Fact]
    public void Wheel_ReadsTheWheelChannel_ClampedAndNotThePressure()
    {
        Assert.Equal(0.3f, Read(ControlSource.Wheel, Ctx(pressure: 1f, wheel: 0.3f)), 1e-6f);
        Assert.Equal(1f, Read(ControlSource.Wheel, Ctx(wheel: 7f)));
        Assert.Equal(0f, Read(ControlSource.Wheel, Ctx(wheel: -2f)));
        Assert.Equal(1f, Read(ControlSource.Wheel, new DabContext(new StrokePoint(Vector2.Zero, 0.2f), 0f, 0f, 0, new DabRandom(1))));  // device without a wheel
    }

    [Fact]
    public void Register_AddsASourceWithoutTouchingDynamicValue_AndUnregisterRemovesIt()
    {
        const ControlSource speedy = (ControlSource)201;
        Assert.False(ControlSources.IsRegistered(speedy));
        Assert.Equal(1f, Read(speedy, Ctx()));                       // nobody home: full effect, like Off

        int seenFade = -1;
        ControlSources.Register(speedy, (in DabContext c, int fade) => { seenFade = fade; return c.Distance / 100f; });
        try
        {
            Assert.True(ControlSources.IsRegistered(speedy));
            var v = new DynamicValue { Control = speedy, Minimum = 0.2f, FadeSteps = 9 };
            DabContext c = new(new StrokePoint(Vector2.Zero), 0f, 50f, 0, new DabRandom(1));
            Assert.Equal(0.2f + 0.8f * 0.5f, v.Evaluate(in c, RandomChannel.Of("test.custom")), 1e-6f);
            Assert.Equal(9, seenFade);                                // the editor's FadeSteps reach the reader
        }
        finally { Assert.True(ControlSources.Unregister(speedy)); }

        Assert.False(ControlSources.IsRegistered(speedy));
        Assert.False(ControlSources.Unregister(speedy));
        Assert.Equal(1f, Read(speedy, Ctx()));
    }

    [Fact]
    public void Register_RefusesOffBadIdsDuplicatesAndNull()
    {
        ControlReader zero = (in DabContext _, int _) => 0f;
        Assert.Throws<ArgumentOutOfRangeException>(() => ControlSources.Register(ControlSource.Off, zero));
        Assert.Throws<ArgumentOutOfRangeException>(() => ControlSources.Register((ControlSource)(-1), zero));
        Assert.Throws<ArgumentOutOfRangeException>(() => ControlSources.Register((ControlSource)(ControlSources.MaxId + 1), zero));
        Assert.Throws<ArgumentNullException>(() => ControlSources.Register((ControlSource)202, null!));
        Assert.Throws<InvalidOperationException>(() => ControlSources.Register(ControlSource.Pressure, zero));   // built-ins are taken

        ControlSources.Register((ControlSource)203, zero);
        try { Assert.Throws<InvalidOperationException>(() => ControlSources.Register((ControlSource)203, zero)); }
        finally { ControlSources.Unregister((ControlSource)203); }
    }

    [Fact]
    public void BuiltInSources_CannotBeUnregistered()
    {
        foreach (ControlSource s in Enum.GetValues<ControlSource>())
        {
            Assert.False(ControlSources.Unregister(s));
            if (s != ControlSource.Off) Assert.True(ControlSources.IsRegistered(s), s.ToString());   // every enum value has a reader
        }
        Assert.False(ControlSources.IsRegistered(ControlSource.Off));
    }

    [Fact]
    public void Registering_WhileOtherThreadsRead_NeverBreaksTheBuiltIns()
    {
        var ids = Enumerable.Range(210, 30).Select(i => (ControlSource)i).ToArray();
        DabContext c = Ctx(pressure: 0.25f, wheel: 0.75f);
        try
        {
            Parallel.For(0, 60, i =>
            {
                if (i < ids.Length) ControlSources.Register(ids[i], (in DabContext _, int _) => 0.5f);
                for (int k = 0; k < 200; k++)
                {
                    Assert.Equal(0.25f, Read(ControlSource.Pressure, c));
                    Assert.Equal(0.75f, Read(ControlSource.Wheel, c));
                }
            });
            Assert.All(ids, s => Assert.Equal(0.5f, Read(s, c)));
        }
        finally { foreach (ControlSource s in ids) ControlSources.Unregister(s); }
    }

    // ---- the interpolator ----

    private static BrushSettings Brush(float diameter, float spacing, Action<ShapeDynamics> configure)
    {
        var brush = new BrushSettings { Diameter = diameter, Spacing = spacing, PressureControlsSize = false };
        ShapeDynamics sd = brush.Get<ShapeDynamics>();
        sd.Enabled = true;
        configure(sd);
        return brush;
    }

    private static List<Dab> Stroke(BrushSettings brush, params StrokePoint[] points)
    {
        var dabs = new List<Dab>();
        var walker = new StrokeInterpolator();
        walker.Begin(points[0], brush, dabs, seed: 9);
        for (int i = 1; i < points.Length; i++) walker.Extend(points[i], brush, dabs);
        walker.End();
        return dabs;
    }

    private static StrokePoint P(float x, float y, float wheel = 1f) => new(new Vector2(x, y), Wheel: wheel);

    [Fact]
    public void InitialDirection_KeepsTheAngleOfTheFirstLeg_DirectionFollowsTheTurn()
    {
        StrokePoint[] hook = [P(10, 10), P(50, 50), P(50, 110)];
        List<Dab> initial = Stroke(Brush(12f, 0.5f, sd => sd.Angle.Control = ControlSource.InitialDirection), hook);
        List<Dab> direction = Stroke(Brush(12f, 0.5f, sd => sd.Angle.Control = ControlSource.Direction), hook);

        Assert.All(initial.Skip(1), d => Assert.Equal(MathF.PI / 4f, d.Angle, 1e-4f));
        Assert.Equal(0f, initial[0].Angle);                                    // the first dab is emitted before the pointer has moved
        Assert.Equal(MathF.PI / 2f, direction[^1].Angle, 1e-4f);
        Assert.NotEqual(initial[^1].Angle, direction[^1].Angle);
    }

    [Fact]
    public void InitialDirection_IgnoresAWobbleShorterThanTheLockDistance()
    {
        // 2 px right (not yet locked), then straight down: the lock must pick the downward leg, and all its dabs (also the first ones) get it.
        List<Dab> dabs = Stroke(Brush(4f, 0.25f, sd => sd.Angle.Control = ControlSource.InitialDirection), P(10, 10), P(12, 10), P(12, 40));
        Assert.All(dabs.Where(d => d.Position.X <= 12f && d.Position.Y == 10f), d => Assert.Equal(0f, d.Angle, 1e-4f));
        List<Dab> down = [.. dabs.Where(d => d.Position.Y > 10.5f)];
        Assert.True(down.Count > 10);
        Assert.All(down, d => Assert.Equal(MathF.PI / 2f, d.Angle, 1e-4f));
    }

    [Fact]
    public void InitialDirection_StartsFreshOnEveryStroke()
    {
        BrushSettings brush = Brush(12f, 0.5f, sd => sd.Angle.Control = ControlSource.InitialDirection);
        var walker = new StrokeInterpolator();
        var first = new List<Dab>();
        walker.Begin(P(0, 0), brush, first, seed: 1);
        walker.Extend(P(60, 0), brush, first);
        walker.End();
        var second = new List<Dab>();
        walker.Begin(P(0, 0), brush, second, seed: 1);
        walker.Extend(P(0, 60), brush, second);
        Assert.Equal(0f, first[^1].Angle, 1e-4f);
        Assert.Equal(MathF.PI / 2f, second[^1].Angle, 1e-4f);
    }

    [Fact]
    public void Wheel_IsInterpolatedAlongAStraightSegment()
    {
        List<Dab> dabs = Stroke(Brush(20f, 0.1f, sd => { sd.Size.Control = ControlSource.Wheel; sd.Size.Minimum = 0.1f; }), P(0, 0, 1f), P(100, 0, 0f));
        Dab middle = dabs.OrderBy(d => MathF.Abs(d.Position.X - 50f)).First();
        Assert.Equal(20f * (0.1f + 0.9f * 0.5f), middle.Diameter, 0.6f);
        Assert.Equal(20f, dabs[0].Diameter, 1e-3f);
        for (int i = 1; i < dabs.Count; i++) Assert.True(dabs[i].Diameter <= dabs[i - 1].Diameter + 1e-4f);
    }

    [Fact]
    public void Wheel_IsInterpolatedAlongASmoothedPath_Too()
    {
        BrushSettings brush = Brush(20f, 0.1f, sd => { sd.Size.Control = ControlSource.Wheel; sd.Size.Minimum = 0.1f; });
        brush.Get<TipShape>().Interpolation = PathInterpolation.Smooth;
        List<Dab> dabs = Stroke(brush, P(0, 0, 1f), P(60, 20, 0.5f), P(120, 0, 0f));
        Assert.Equal(20f, dabs[0].Diameter, 1e-3f);
        Assert.True(dabs[^1].Diameter < 20f * 0.1f + 1f, $"last dab {dabs[^1].Diameter}");
        for (int i = 1; i < dabs.Count; i++) Assert.True(dabs[i].Diameter <= dabs[i - 1].Diameter + 1e-4f);
    }

    [Fact]
    public void AMoveWithoutDistance_StillUpdatesTheWheel()
    {
        // the pen did not move but the wheel did: the next segment must start from the NEW wheel (0), not lerp from the old one (1)
        List<Dab> dabs = Stroke(Brush(20f, 0.1f, sd => { sd.Size.Control = ControlSource.Wheel; sd.Size.Minimum = 0.1f; }), P(0, 0, 1f), P(0, 0, 0f), P(100, 0, 0f));
        Assert.All(dabs.Skip(1), d => Assert.Equal(2f, d.Diameter, 1e-3f));
    }

    [Fact]
    public void SameSeedAndSamePath_GiveTheSameDabs_WithJitterOnTopOfTheNewSources()
    {
        BrushSettings Make() => Brush(12f, 0.4f, sd => { sd.Angle.Control = ControlSource.InitialDirection; sd.Angle.Jitter = 0.5f; sd.Size.Control = ControlSource.Wheel; sd.Size.Jitter = 0.3f; });
        StrokePoint[] path = [P(0, 0, 1f), P(40, 30, 0.5f), P(40, 90, 0.1f)];
        Assert.Equal(Stroke(Make(), path), Stroke(Make(), path));
    }

    // ---- Brush Pose and presets ----

    [Fact]
    public void Pose_CanReplaceTheWheel_AndLeavesTheOtherChannelsAlone()
    {
        var pose = new BrushPose { Enabled = true, OverrideWheel = true, Wheel = 0.2f };
        StrokePoint filtered = pose.Filter(new StrokePoint(new Vector2(3, 4), 0.6f, 0.4f, 1.2f, 0.9f));
        Assert.Equal(new StrokePoint(new Vector2(3, 4), 0.6f, 0.4f, 1.2f, 0.2f), filtered);

        var off = new BrushPose { Wheel = 0.2f };
        Assert.Equal(0.9f, off.Filter(new StrokePoint(Vector2.Zero, Wheel: 0.9f)).Wheel);
        Assert.Equal(1f, new BrushPose().Wheel);
        Assert.Equal(1f, new BrushPose { Wheel = 9f }.Wheel);
        Assert.Equal(0f, new BrushPose { Wheel = -1f }.Wheel);
    }

    [Fact]
    public void NewSourcesAndPoseWheel_SurviveAPresetRoundTrip_WithoutChangingThePresetCode()
    {
        BrushSettings original = Brush(14f, 0.3f, sd => { sd.Angle.Control = ControlSource.InitialDirection; sd.Size.Control = ControlSource.Wheel; sd.Size.Minimum = 0.3f; });
        BrushPose pose = original.Get<BrushPose>();
        pose.Enabled = true;
        pose.OverrideWheel = true;
        pose.Wheel = 0.35f;

        string json = PresetJson.Write(new BrushPreset("Wheel", "Test", original));
        Assert.Contains("InitialDirection", json);
        PresetLoadResult loaded = PresetJson.Read(json);

        Assert.Empty(loaded.Warnings);
        ShapeDynamics sd2 = loaded.Preset.Brush.Get<ShapeDynamics>();
        Assert.Equal(ControlSource.InitialDirection, sd2.Angle.Control);
        Assert.Equal(ControlSource.Wheel, sd2.Size.Control);
        BrushPose pose2 = loaded.Preset.Brush.Get<BrushPose>();
        Assert.True(pose2.OverrideWheel);
        Assert.Equal(0.35f, pose2.Wheel, 1e-6f);
        Assert.Equal(json, PresetJson.Write(loaded.Preset));
    }
}

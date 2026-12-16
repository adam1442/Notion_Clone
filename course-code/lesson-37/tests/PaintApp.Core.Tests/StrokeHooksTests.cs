using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class StrokeHooksTests
{
    // Test doubles: each one is a normal parameter group that opts into one extension point.
    private sealed class FixedPressure : BrushParameter<FixedPressure>, IInputFilter
    {
        public override int Order => 50;

        public float Value { get; set; } = 0.25f;

        public override void Apply(ref DabDraft dab, in DabContext context) { }

        public StrokePoint Filter(StrokePoint point) => point with { Pressure = Value };
    }

    private sealed class Hold : BrushParameter<Hold>, IHeldDabSource
    {
        public override int Order => 900;

        public float RatePerSecond { get; set; } = 8f;

        public float DelaySeconds { get; set; } = 0.25f;

        public override void Apply(ref DabDraft dab, in DabContext context) { }
    }

    private sealed class HalveAlpha : BrushParameter<HalveAlpha>, IStrokeAlphaFilter
    {
        public override int Order => 900;

        public override void Apply(ref DabDraft dab, in DabContext context) { }

        public void Apply(AlphaPlane plane)
        {
            for (int i = 0; i < plane.Data.Length; i++) plane.Data[i] *= 0.5f;
        }
    }

    private static BrushSettings Brush() => new() { Diameter = 20, Spacing = 0.25f, Hardness = 1f };

    private static List<Dab> Stroke(BrushSettings brush, Func<StrokeSession, List<Dab>, int>? after = null)
    {
        var session = new StrokeSession();
        var dabs = new List<Dab>();
        session.Begin(new StrokePoint(new Vector2(20, 30)), brush, dabs, 7);
        session.Extend(new StrokePoint(new Vector2(120, 30)), brush, dabs);
        after?.Invoke(session, dabs);
        session.End(brush, dabs);
        return dabs;
    }

    [Fact]
    public void With_ReturnsOnlyMatchingGroups_AndRefreshesWhenTheSetChanges()
    {
        var set = new ParameterSet();
        Assert.Empty(set.With<IInputFilter>());

        set.Set(new FixedPressure());
        set.Set(new Hold());
        Assert.Single(set.With<IInputFilter>());
        Assert.Single(set.With<IHeldDabSource>());
        Assert.Empty(set.With<IStrokeAlphaFilter>());

        set.Set(new HalveAlpha());
        Assert.Single(set.With<IStrokeAlphaFilter>());
        Assert.Same(set.With<IInputFilter>(), set.With<IInputFilter>()); // cached
    }

    [Fact]
    public void With_IsIndependentPerClone()
    {
        BrushSettings a = Brush();
        a.Parameters.Set(new FixedPressure());
        BrushSettings b = a.Clone();
        b.Parameters.Set(new Hold());

        Assert.Empty(a.Parameters.With<IHeldDabSource>());
        Assert.Single(b.Parameters.With<IHeldDabSource>());
    }

    [Fact]
    public void InputFilter_Disabled_ChangesNothing()
    {
        BrushSettings plain = Brush();
        BrushSettings withFilter = Brush();
        withFilter.Parameters.Set(new FixedPressure { Enabled = false });

        Assert.Equal(Stroke(plain), Stroke(withFilter));
    }

    [Fact]
    public void InputFilter_Enabled_ActsBeforeTheDabPipeline()
    {
        BrushSettings plain = Brush();
        BrushSettings filtered = Brush();
        filtered.Parameters.Set(new FixedPressure { Enabled = true, Value = 0.25f });

        float full = Stroke(plain).Max(d => d.Diameter);
        float thin = Stroke(filtered).Max(d => d.Diameter);
        Assert.True(thin < full * 0.6f, $"thin {thin} full {full}");
    }

    [Fact]
    public void Held_NothingBeforeTheDelay_ThenTheConfiguredRate()
    {
        BrushSettings brush = Brush();
        brush.Parameters.Set(new Hold { Enabled = true, RatePerSecond = 8f, DelaySeconds = 0.25f });

        var session = new StrokeSession();
        var dabs = new List<Dab>();
        session.Begin(new StrokePoint(new Vector2(40, 40)), brush, dabs, 1);
        int baseline = dabs.Count;

        Assert.Equal(0, session.Tick(0.125f, brush, dabs));
        Assert.Equal(0, session.Tick(0.125f, brush, dabs)); // delay reached exactly, nothing due yet
        Assert.Equal(2, session.Tick(0.25f, brush, dabs));   // 0.25 s past the delay at 8 per second
        Assert.Equal(baseline + 2, dabs.Count);
        Assert.All(dabs.Skip(baseline), d => Assert.Equal(new Vector2(40, 40), d.Position));
    }

    [Fact]
    public void Held_MovementRestartsTheClock()
    {
        BrushSettings brush = Brush();
        brush.Parameters.Set(new Hold { Enabled = true, RatePerSecond = 8f, DelaySeconds = 0.25f });

        var session = new StrokeSession();
        var dabs = new List<Dab>();
        session.Begin(new StrokePoint(new Vector2(40, 40)), brush, dabs, 1);
        Assert.Equal(0, session.Tick(0.25f, brush, dabs));
        session.Extend(new StrokePoint(new Vector2(60, 40)), brush, dabs); // moved: idle time is forgotten
        Assert.Equal(0, session.Tick(0.25f, brush, dabs));
        Assert.True(session.Tick(0.25f, brush, dabs) > 0);
    }

    [Fact]
    public void Held_IsRepeatableAndAdvancesTheRandomIndex()
    {
        BrushSettings Make()
        {
            BrushSettings b = Brush();
            b.Parameters.Set(new Hold { Enabled = true, RatePerSecond = 8f, DelaySeconds = 0f });
            return b;
        }

        List<Dab> Run()
        {
            BrushSettings b = Make();
            var s = new StrokeSession();
            var d = new List<Dab>();
            s.Begin(new StrokePoint(new Vector2(10, 10)), b, d, 3);
            s.Tick(1f, b, d);
            return d;
        }

        Assert.Equal(Run(), Run());
        Assert.Equal(9, Run().Count); // 1 from Begin + 8 held
    }

    [Fact]
    public void Held_WithoutASourceOrWhenIdle_AddsNothing()
    {
        var session = new StrokeSession();
        var dabs = new List<Dab>();
        Assert.Equal(0, session.Tick(1f, Brush(), dabs)); // no stroke active

        BrushSettings plain = Brush();
        session.Begin(new StrokePoint(new Vector2(5, 5)), plain, dabs, 1);
        Assert.Equal(0, session.Tick(5f, plain, dabs)); // no IHeldDabSource

        BrushSettings off = Brush();
        off.Parameters.Set(new Hold { Enabled = false });
        Assert.Equal(0, session.Tick(5f, off, dabs));
        Assert.Equal(0, session.Tick(-1f, off, dabs));
    }

    [Fact]
    public void Held_LongStallIsCappedPerTick()
    {
        BrushSettings brush = Brush();
        brush.Parameters.Set(new Hold { Enabled = true, RatePerSecond = 60f, DelaySeconds = 0f });
        var session = new StrokeSession();
        var dabs = new List<Dab>();
        session.Begin(new StrokePoint(new Vector2(5, 5)), brush, dabs, 1);

        Assert.Equal(32, session.Tick(100f, brush, dabs));
        Assert.True(session.Tick(0.0f + 0.001f, brush, dabs) <= 1); // no payback burst afterwards
    }

    [Fact]
    public void AlphaFilter_ScalesTheFinalPlane_ButNotTheRawAccumulation()
    {
        BrushSettings brush = Brush();
        brush.Parameters.Set(new HalveAlpha { Enabled = true });
        var raster = new CpuStrokeRaster(150, 60);
        raster.Draw(brush, Stroke(brush));

        Assert.Equal(1f, raster[70, 30], 3);                  // raw alpha is untouched
        Assert.Equal(0.5f, raster.FinalAlpha().At(70, 30), 3); // the filter halves it
        byte[] rgba = raster.ToRgba(Vector3.One);
        int i = (30 * 150 + 70) * 4;
        Assert.InRange(rgba[i], 130, 150); // white background * 0.5 + dark ink * 0.5
    }

    [Fact]
    public void AlphaFilter_Disabled_IsTheIdentity()
    {
        BrushSettings plain = Brush();
        BrushSettings withFilter = Brush();
        withFilter.Parameters.Set(new HalveAlpha { Enabled = false });
        var a = new CpuStrokeRaster(150, 60);
        var b = new CpuStrokeRaster(150, 60);
        a.Draw(plain, Stroke(plain));
        b.Draw(withFilter, Stroke(withFilter));

        Assert.Equal(a.ToRgba(Vector3.One), b.ToRgba(Vector3.One));
    }
}

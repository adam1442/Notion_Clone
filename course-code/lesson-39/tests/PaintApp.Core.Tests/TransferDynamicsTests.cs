using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Compositing;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class TransferDynamicsTests
{
    private static BrushSettings Brush(Action<TransferDynamics>? configure = null, float spacing = 0.2f)
    {
        var brush = new BrushSettings { Diameter = 20, Spacing = spacing, Hardness = 1f, PressureControlsSize = false };
        if (configure is not null)
        {
            TransferDynamics t = brush.Get<TransferDynamics>();
            t.Enabled = true;
            configure(t);
        }
        return brush;
    }

    private static List<Dab> Stroke(BrushSettings brush, ulong seed = 1, float length = 400f, float pressure = 1f)
    {
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(new StrokePoint(new Vector2(10, 30), pressure), brush, dabs, seed);
        for (float x = 14; x <= length; x += 4) stroke.Extend(new StrokePoint(new Vector2(x, 30), pressure), brush, dabs);
        stroke.End();
        return dabs;
    }

    [Fact]
    public void Disabled_ChangesNothing()
    {
        BrushSettings plain = Brush();
        BrushSettings off = Brush(t => { t.Flow.Jitter = 1f; t.Opacity.Jitter = 1f; });
        off.Get<TransferDynamics>().Enabled = false;

        Assert.Equal(Stroke(plain), Stroke(off));
        Assert.All(Stroke(plain), d => Assert.Equal(1f, d.Opacity));
    }

    [Fact]
    public void EnabledWithDefaults_IsIdentity()
    {
        Assert.Equal(Stroke(Brush()), Stroke(Brush(_ => { })));
    }

    [Fact]
    public void FlowJitter_StaysWithinOneMinusJitterAndOne()
    {
        List<Dab> dabs = Stroke(Brush(t => t.Flow.Jitter = 0.5f));
        Assert.True(dabs.Count > 80);
        Assert.All(dabs, d => Assert.InRange(d.Flow, 0.5f - 1e-5f, 1f));
        Assert.True(dabs.Min(d => d.Flow) < 0.6f && dabs.Max(d => d.Flow) > 0.95f); // the range is really used
        Assert.InRange(dabs.Average(d => d.Flow), 0.70f, 0.80f);                   // mean of 1 - 0.5u is 0.75
    }

    [Fact]
    public void OpacityJitter_RespectsMinimum()
    {
        List<Dab> dabs = Stroke(Brush(t => { t.Opacity.Jitter = 1f; t.Opacity.Minimum = 0.4f; }));
        Assert.All(dabs, d => Assert.InRange(d.Opacity, 0.4f - 1e-5f, 1f));
        Assert.True(dabs.Min(d => d.Opacity) < 0.5f);
    }

    [Fact]
    public void OpacityControlledByPressure_IsLinearWithTheDefaultCurve()
    {
        BrushSettings brush = Brush(t => t.Opacity.Control = ControlSource.Pressure);
        Assert.All(Stroke(brush, pressure: 0.5f), d => Assert.Equal(0.5f, d.Opacity, 3));
    }

    [Fact]
    public void SameSeed_SameResult_DifferentSeed_DifferentResult()
    {
        BrushSettings brush = Brush(t => { t.Flow.Jitter = 1f; t.Opacity.Jitter = 1f; });
        Assert.Equal(Stroke(brush, seed: 5), Stroke(brush, seed: 5));
        Assert.NotEqual(Stroke(brush, seed: 5), Stroke(brush, seed: 6));
    }

    [Fact]
    public void FlowAndOpacityUseIndependentRandomNumbers()
    {
        List<Dab> dabs = Stroke(Brush(t => { t.Flow.Jitter = 1f; t.Opacity.Jitter = 1f; }));
        int equal = dabs.Count(d => MathF.Abs(d.Flow - d.Opacity) < 1e-6f);
        Assert.True(equal < dabs.Count / 20, "flow and opacity must not be copies of each other");

        // changing only the opacity jitter must not move the flow values (stateless RNG)
        List<Dab> flowOnly = Stroke(Brush(t => t.Flow.Jitter = 1f));
        Assert.Equal(flowOnly.Select(d => d.Flow), dabs.Select(d => d.Flow));
    }

    [Fact]
    public void Transfer_DoesNotMoveOrResizeDabs()
    {
        List<Dab> a = Stroke(Brush());
        List<Dab> b = Stroke(Brush(t => { t.Flow.Jitter = 1f; t.Opacity.Jitter = 1f; }));
        Assert.Equal(a.Select(d => (d.Position, d.Diameter, d.Angle)), b.Select(d => (d.Position, d.Diameter, d.Angle)));
    }

    [Fact]
    public void Clone_DoesNotShareDynamicValues()
    {
        TransferDynamics original = new() { Enabled = true };
        TransferDynamics copy = original.Clone();
        copy.Opacity.Jitter = 0.9f;
        copy.Flow.Minimum = 0.3f;
        Assert.Equal(0f, original.Opacity.Jitter);
        Assert.Equal(0f, original.Flow.Minimum);
    }

    [Fact]
    public void ToDab_ClampsOpacityToZeroOne()
    {
        var draft = new DabDraft(Vector2.Zero, 10f, 1f) { Opacity = 3f };
        Assert.Equal(1f, draft.ToDab().Opacity);
        draft.Opacity = -2f;
        Assert.Equal(0f, draft.ToDab().Opacity);
    }

    [Fact]
    public void CapMath_Formulas()
    {
        Assert.Equal(0.3f, AlphaMath.Capped(0.9f, 0.3f));
        Assert.Equal(0.2f, AlphaMath.Capped(0.2f, 0.3f));
        Assert.Equal(0.9f, AlphaMath.Capped(0.9f, -1f)); // unowned = no ceiling
        Assert.Equal(1f / 3f, AlphaMath.CapScale(0.9f, 0.3f), 5);
        Assert.Equal(1f, AlphaMath.CapScale(0.2f, 0.3f));
        Assert.Equal(1f, AlphaMath.CapScale(0f, 0.3f));
    }

    private static float CenterAlpha(BrushSettings brush, List<Dab> dabs)
    {
        var raster = new CpuStrokeRaster(420, 60);
        raster.Draw(brush, dabs);
        return raster[200, 30];
    }

    [Fact]
    public void Raster_OpacityCeilingStopsBuildUp()
    {
        BrushSettings brush = Brush(spacing: 0.1f);
        var dabs = Enumerable.Range(0, 30).Select(i => new Dab(new Vector2(200f + i * 0.2f, 30f), 20f, 1f, Opacity: 0.4f)).ToList();
        Assert.Equal(0.4f, CenterAlpha(brush, dabs), 4);

        var noCap = Enumerable.Range(0, 30).Select(i => new Dab(new Vector2(200f + i * 0.2f, 30f), 20f, 0.5f)).ToList();
        Assert.True(CenterAlpha(brush, noCap) > 0.99f); // without a ceiling, flow 0.5 builds up to ~1
    }

    [Fact]
    public void Raster_LastOwnerWins_SoALaterHigherCeilingRaisesTheAlpha()
    {
        BrushSettings brush = Brush();
        var dabs = new List<Dab>
        {
            new(new Vector2(200, 30), 20f, 1f, Opacity: 0.3f),
            new(new Vector2(200, 30), 20f, 1f, Opacity: 0.9f),
        };
        Assert.Equal(0.9f, CenterAlpha(brush, dabs), 4);

        dabs.Reverse();
        Assert.Equal(0.3f, CenterAlpha(brush, dabs), 4);
    }

    [Fact]
    public void Raster_DabsWithOpacityOne_BehaveLikeLesson11()
    {
        BrushSettings brush = Brush();
        List<Dab> dabs = Stroke(brush);
        var a = new CpuStrokeRaster(420, 60);
        a.Draw(brush, dabs);
        Assert.Equal(AlphaMath.Accumulate(1f, 1), a[10, 30], 4); // a hard dab: alpha 1 at its center
        Assert.True(a.TotalAlpha() > 100f);
    }

    [Fact]
    public void Raster_PixelsWithoutOwner_KeepTheirAlpha()
    {
        // a soft dab: pixels at coverage < 0.5 are not owned, so the ceiling cannot hide the faint edge
        var brush = new BrushSettings { Diameter = 40, Hardness = 0f, PressureControlsSize = false };
        var raster = new CpuStrokeRaster(80, 80);
        raster.Draw(brush, [new Dab(new Vector2(40, 40), 40f, 1f, Opacity: 0f)]);
        Assert.Equal(0f, raster[40, 40]);          // owned center: ceiling 0
        Assert.True(raster[40 + 19, 40] > 0f);     // faint edge: not owned, alpha kept
    }
}

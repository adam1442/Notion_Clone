using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dual;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class DualBrushTests
{
    private static readonly DualParams Hard = new(Size: 0.2f, Spacing: 1f, Scatter: 0f, Count: 1, Hardness: 1f, DualMode.Multiply, PerTip: false);

    private static BrushSettings Brush(Action<DualBrush>? configure = null)
    {
        var brush = new BrushSettings { Diameter = 40, Spacing = 0.15f, Hardness = 1f, PressureControlsSize = false };
        if (configure is not null)
        {
            DualBrush d = brush.Get<DualBrush>();
            d.Enabled = true;
            configure(d);
        }
        return brush;
    }

    private static List<Dab> Stroke(BrushSettings brush, ulong seed = 1)
    {
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(new StrokePoint(new Vector2(10, 30), 1f), brush, dabs, seed);
        for (float x = 14; x <= 300; x += 4) stroke.Extend(new StrokePoint(new Vector2(x, 30), 1f), brush, dabs);
        stroke.End();
        return dabs;
    }

    private static float MeanMask(DualParams d, uint seed)
    {
        double sum = 0;
        int n = 0;
        for (float y = -3f; y < 3f; y += 0.037f)
            for (float x = -3f; x < 3f; x += 0.037f, n++)
                sum += DualMath.Mask(new Vector2(x, y), d, seed);
        return (float)(sum / n);
    }

    [Fact]
    public void Hash_IsDeterministicInRangeAndVaried()
    {
        Assert.Equal(DualMath.Hash(5, 3, -2, 1, 1), DualMath.Hash(5, 3, -2, 1, 1));
        var values = Enumerable.Range(-20, 40).Select(i => DualMath.Hash(7, i, i * 3, 0, 1)).ToList();
        Assert.All(values, v => Assert.InRange(v, 0f, 0.999999f));
        Assert.True(values.Distinct().Count() > 35);
        Assert.NotEqual(DualMath.Hash(7, 1, 1, 0, 1), DualMath.Hash(7, 1, 1, 0, 2)); // salt separates x and y
    }

    [Fact]
    public void SeedOf_RoundTripsTheDabSeedExactly()
    {
        for (uint k = 0; k < 16777216; k += 1_000_003)
            Assert.Equal(k, DualMath.SeedOf(k / 16777216f));
    }

    [Fact]
    public void Mask_StaysInUnitRange_AndDependsOnSeed()
    {
        DualParams d = Hard with { Scatter = 1f, Count = 3, Hardness = 0.5f };
        float diff = 0;
        for (float x = -2f; x < 2f; x += 0.05f)
        {
            float a = DualMath.Mask(new Vector2(x, 0.3f), d, 1), b = DualMath.Mask(new Vector2(x, 0.3f), d, 2);
            Assert.InRange(a, 0f, 1f);
            diff += MathF.Abs(a - b);
        }
        Assert.True(diff > 1f);
    }

    [Fact]
    public void Mask_RegularGrid_HasStampsAtCellCentersAndGapsAtCorners()
    {
        // size 0.2, spacing 2 => cell 0.8; centers at (0.4 + 0.8k); corners at 0.8k are 0.566 away from every center
        DualParams d = Hard with { Spacing = 2f };
        Assert.Equal(1f, DualMath.Mask(new Vector2(0.4f, 0.4f), d, 1), 5);
        Assert.Equal(1f, DualMath.Mask(new Vector2(-0.4f, 1.2f), d, 1), 5);
        Assert.Equal(0f, DualMath.Mask(new Vector2(0f, 0f), d, 1), 5);
        Assert.Equal(0f, DualMath.Mask(new Vector2(0.8f, 0.8f), d, 1), 5);
    }

    [Fact]
    public void Mask_WithoutScatter_IsPeriodicInTheCell()
    {
        DualParams d = Hard with { Spacing = 1.5f, Hardness = 0.3f };
        var p = new Vector2(0.123f, -0.456f);
        float a = DualMath.Mask(p, d, 9);
        Assert.Equal(a, DualMath.Mask(p + new Vector2(d.Cell, 0f), d, 9), 4);
        Assert.Equal(a, DualMath.Mask(p + new Vector2(0f, -2f * d.Cell), d, 9), 4);
    }

    [Fact]
    public void Mask_CoverageMatchesTheAreaOfTheStamps()
    {
        // touching circles (spacing 1): area fraction pi/4 = 0.785; the soft edge costs a little
        float mean = MeanMask(Hard, 1);
        Assert.InRange(mean, 0.70f, 0.80f);
    }

    [Fact]
    public void MoreStampsCoverMore()
    {
        DualParams one = Hard with { Spacing = 2f, Scatter = 1f };
        Assert.True(MeanMask(one with { Count = 4 }, 3) > MeanMask(one, 3) * 1.5f);
    }

    [Fact]
    public void Apply_MultiplyAndSubtractAreComplements()
    {
        Assert.Equal(0.2f, DualMath.Apply(0.8f, 0.25f, DualMode.Multiply), 5);
        Assert.Equal(0.6f, DualMath.Apply(0.8f, 0.25f, DualMode.Subtract), 5);
        Assert.Equal(0.8f, DualMath.Apply(0.8f, 0.25f, DualMode.Multiply) + DualMath.Apply(0.8f, 0.25f, DualMode.Subtract), 5);
    }

    [Fact]
    public void Properties_AreClamped()
    {
        var d = new DualBrush { Spacing = 0.1f, Count = 99, Size = 5f, Scatter = -1f };
        Assert.Equal(DualMath.MinSpacing, d.Spacing);
        Assert.Equal(4, d.Count);
        Assert.Equal(1f, d.Size);
        Assert.Equal(0f, d.Scatter);
    }

    [Fact]
    public void Disabled_GivesNoSeed_AndEnabledGivesSeedsInRange()
    {
        BrushSettings off = Brush(_ => { });
        off.Get<DualBrush>().Enabled = false;
        Assert.All(Stroke(off), d => Assert.Equal(-1f, d.DualSeed));
        Assert.All(Stroke(Brush(_ => { })), d => Assert.InRange(d.DualSeed, 0f, 0.99999994f));
    }

    [Fact]
    public void PerStroke_UsesOneSeed_PerTip_UsesManyAndIsReproducible()
    {
        List<Dab> stroke = Stroke(Brush(d => d.PerTip = false));
        Assert.Single(stroke.Select(d => d.DualSeed).Distinct());

        BrushSettings perTip = Brush(d => d.PerTip = true);
        List<Dab> a = Stroke(perTip, seed: 4);
        Assert.True(a.Select(d => d.DualSeed).Distinct().Count() > a.Count / 2);
        Assert.Equal(a, Stroke(perTip, seed: 4));
        Assert.NotEqual(a, Stroke(perTip, seed: 5));
    }

    [Fact]
    public void Dual_DoesNotMoveResizeOrReflowDabs()
    {
        var plain = Stroke(Brush());
        var dual = Stroke(Brush(d => d.PerTip = true));
        Assert.Equal(plain.Select(d => (d.Position, d.Diameter, d.Flow, d.Opacity, d.Angle)), dual.Select(d => (d.Position, d.Diameter, d.Flow, d.Opacity, d.Angle)));
    }

    private static float Total(BrushSettings brush, Dab dab)
    {
        var raster = new CpuStrokeRaster(120, 80);
        raster.Draw(brush, [dab]);
        return raster.TotalAlpha();
    }

    [Fact]
    public void Raster_MultiplyPlusSubtract_EqualsThePlainDab_AndDualCutsPaint()
    {
        var dab = new Dab(new Vector2(60, 40), 60f, 1f, DualSeed: 0.3f);
        float plain = Total(Brush(), dab with { DualSeed = -1f });
        float multiply = Total(Brush(d => { d.Size = 0.2f; d.Mode = DualMode.Multiply; }), dab);
        float subtract = Total(Brush(d => { d.Size = 0.2f; d.Mode = DualMode.Subtract; }), dab);

        Assert.True(multiply < plain * 0.9f && subtract < plain * 0.9f);
        Assert.Equal(plain, multiply + subtract, 1);
    }

    [Fact]
    public void Raster_NoSeedOrDisabled_EqualsPlain()
    {
        var dab = new Dab(new Vector2(60, 40), 60f, 1f);
        float plain = Total(Brush(), dab);
        Assert.Equal(plain, Total(Brush(_ => { }), dab)); // DualSeed = -1: no dual
        BrushSettings off = Brush(_ => { });
        off.Get<DualBrush>().Enabled = false;
        Assert.Equal(plain, Total(off, dab with { DualSeed = 0.4f }));
    }

    [Fact]
    public void Raster_CanvasLattice_IsTheSameForTwoDabsOnTheSameStroke()
    {
        BrushSettings brush = Brush(d => d.Size = 0.15f);
        var a = new CpuStrokeRaster(120, 80);
        a.Draw(brush, [new Dab(new Vector2(50, 40), 60f, 1f, DualSeed: 0.25f)]);
        var b = new CpuStrokeRaster(120, 80);
        b.Draw(brush, [new Dab(new Vector2(58, 43), 60f, 1f, DualSeed: 0.25f)]);
        foreach ((int x, int y) in new[] { (55, 40), (60, 42), (50, 45), (62, 38) })
            Assert.Equal(a[x, y], b[x, y], 4);
    }

    [Fact]
    public void Clone_IsIndependent()
    {
        var original = new DualBrush { Enabled = true, Size = 0.3f };
        DualBrush copy = original.Clone();
        copy.Size = 0.9f;
        Assert.Equal(0.3f, original.Size);
    }
}

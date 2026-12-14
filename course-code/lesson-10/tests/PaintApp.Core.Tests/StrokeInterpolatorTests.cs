using System.Numerics;
using PaintApp.Core.Brushes;

namespace PaintApp.Core.Tests;

public class StrokeInterpolatorTests
{
    // diameter 20 * spacing 0.1 = 2 px between dabs
    private static BrushSettings TwoPixelBrush() => new() { Diameter = 20f, Spacing = 0.1f };

    [Fact]
    public void Begin_EmitsOneDabAtStart()
    {
        var dabs = new List<Dab>();
        new StrokeInterpolator().Begin(new Vector2(5, 7), TwoPixelBrush(), dabs);

        Assert.Single(dabs);
        Assert.Equal(new Vector2(5, 7), dabs[0].Position);
    }

    [Fact]
    public void StraightLine_ProducesEvenlySpacedDabs()
    {
        var brush = TwoPixelBrush();
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();

        stroke.Begin(Vector2.Zero, brush, dabs);
        stroke.Extend(new Vector2(10, 0), brush, dabs);

        Assert.Equal(6, dabs.Count); // x = 0,2,4,6,8,10
        for (int i = 0; i < dabs.Count; i++)
            Assert.Equal(i * 2f, dabs[i].Position.X, 1e-4f);
    }

    [Fact]
    public void SplittingTheSegment_DoesNotChangeDabPositions()
    {
        var brush = TwoPixelBrush();
        var whole = new List<Dab>();
        var split = new List<Dab>();

        var a = new StrokeInterpolator();
        a.Begin(Vector2.Zero, brush, whole);
        a.Extend(new Vector2(10, 0), brush, whole);

        var b = new StrokeInterpolator();
        b.Begin(Vector2.Zero, brush, split);
        b.Extend(new Vector2(3, 0), brush, split);
        b.Extend(new Vector2(3.5f, 0), brush, split);
        b.Extend(new Vector2(10, 0), brush, split);

        Assert.Equal(whole.Count, split.Count);
        for (int i = 0; i < whole.Count; i++)
            Assert.Equal(whole[i].Position.X, split[i].Position.X, 1e-3f);
    }

    [Fact]
    public void StandingStill_EmitsNothing()
    {
        var brush = TwoPixelBrush();
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(new Vector2(4, 4), brush, dabs);

        stroke.Extend(new Vector2(4, 4), brush, dabs);

        Assert.Single(dabs);
    }

    [Fact]
    public void ExtendBeforeBegin_IsIgnored()
    {
        var dabs = new List<Dab>();
        new StrokeInterpolator().Extend(new Vector2(10, 10), TwoPixelBrush(), dabs);
        Assert.Empty(dabs);
    }

    [Fact]
    public void HundredPixelLine_Diameter10_Spacing025_Emits41Dabs()
    {
        var brush = new BrushSettings { Diameter = 10f, Spacing = 0.25f }; // 2.5 px
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();

        stroke.Begin(Vector2.Zero, brush, dabs);
        stroke.Extend(new Vector2(100, 0), brush, dabs);

        Assert.Equal(41, dabs.Count);
    }

    [Fact]
    public void TinyBrush_NeverSpacesBelowOnePixel()
    {
        var brush = new BrushSettings { Diameter = 1f, Spacing = 0.01f };
        Assert.Equal(1f, brush.SpacingInPixels);
    }

    [Fact]
    public void Settings_AreClamped()
    {
        var brush = new BrushSettings { Diameter = -5f, Hardness = 9f };
        Assert.Equal(1f, brush.Diameter);
        Assert.Equal(1f, brush.Hardness);
    }
}

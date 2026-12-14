using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Compositing;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class FlowOpacityTests
{
    [Fact]
    public void WithoutStrokeBuffer_OpacityAccumulatesPastTheCap()
    {
        // lesson-2 style: every dab painted straight on the canvas with alpha = opacity
        float alpha = AlphaMath.Accumulate(flow: 0.5f, dabCount: 10);
        Assert.True(alpha > 0.99f); // "50% opacity" became ~100%
    }

    [Fact]
    public void WithStrokeBuffer_OpacityIsAHardCap()
    {
        const float opacity = 0.5f;
        float previous = 0f;

        for (int dabs = 1; dabs <= 200; dabs++)
        {
            float final = AlphaMath.Commit(AlphaMath.Accumulate(1f, dabs), opacity);
            Assert.True(final <= opacity + 1e-6f);
            Assert.True(final >= previous);
            previous = final;
        }
    }

    [Fact]
    public void Flow_BuildsUpGradually()
    {
        Assert.Equal(0.6513216f, AlphaMath.Accumulate(0.1f, 10), 1e-4f); // 1 - 0.9^10
        Assert.True(AlphaMath.Accumulate(0.1f, 3) < AlphaMath.Accumulate(0.1f, 4));
    }

    [Fact]
    public void Settings_AreClamped()
    {
        var brush = new BrushSettings { Opacity = 3f, Flow = -1f };
        Assert.Equal(1f, brush.Opacity);
        Assert.Equal(0f, brush.Flow);
    }

    [Fact]
    public void FlowAt_UsesPressureOnlyWhenEnabled()
    {
        var brush = new BrushSettings { Flow = 0.5f };
        Assert.Equal(0.5f, brush.FlowAt(0.2f));

        brush.PressureControlsFlow = true;
        Assert.Equal(0.25f, brush.FlowAt(0.5f), 1e-5f); // gamma 1: 0.5 * 0.5
    }

    [Fact]
    public void Interpolator_StampsFlowFromBrushAndPressure()
    {
        var brush = new BrushSettings { Flow = 0.8f, PressureControlsFlow = true, PressureControlsSize = false };
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();

        stroke.Begin(new StrokePoint(Vector2.Zero, 1f), brush, dabs);
        stroke.Extend(new StrokePoint(new Vector2(50, 0), 0.5f), brush, dabs);

        Assert.Equal(0.8f, dabs[0].Flow, 1e-5f);
        Assert.True(dabs[^1].Flow < dabs[0].Flow);
    }
}

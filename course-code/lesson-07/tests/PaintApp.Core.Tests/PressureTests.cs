using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class PressureTests
{
    [Fact]
    public void Curve_Gamma1IsIdentity_Gamma2Squares_InputIsClamped()
    {
        Assert.Equal(0.7f, new PressureCurve(1f).Apply(0.7f), 1e-5f);
        Assert.Equal(0.25f, new PressureCurve(2f).Apply(0.5f), 1e-5f);
        Assert.Equal(0f, new PressureCurve(1f).Apply(-3f));
        Assert.Equal(1f, new PressureCurve(1f).Apply(9f));
    }

    [Fact]
    public void DiameterAt_MapsPressureBetweenMinAndFull()
    {
        var brush = new BrushSettings { Diameter = 100f, MinSizeFraction = 0.2f };

        Assert.Equal(20f, brush.DiameterAt(0f), 1e-3f);
        Assert.Equal(60f, brush.DiameterAt(0.5f), 1e-3f);
        Assert.Equal(100f, brush.DiameterAt(1f), 1e-3f);
    }

    [Fact]
    public void DiameterAt_Gamma2_Pressure05_Is17Point5_ForDiameter40Min025()
    {
        var brush = new BrushSettings
        {
            Diameter = 40f,
            MinSizeFraction = 0.25f,
            PressureCurve = new PressureCurve(2f),
        };

        Assert.Equal(17.5f, brush.DiameterAt(0.5f), 1e-3f); // 40 * (0.25 + 0.75 * 0.25)
    }

    [Fact]
    public void PressureDisabled_AlwaysUsesFullDiameter()
    {
        var brush = new BrushSettings { Diameter = 100f, PressureControlsSize = false };
        Assert.Equal(100f, brush.DiameterAt(0f));
    }

    [Fact]
    public void Interpolator_RampsDiameterAlongTheLine()
    {
        var brush = new BrushSettings { Diameter = 10f, MinSizeFraction = 0.2f };
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();

        stroke.Begin(new StrokePoint(Vector2.Zero, 0f), brush, dabs);
        stroke.Extend(new StrokePoint(new Vector2(100, 0), 1f), brush, dabs);

        Assert.Equal(2f, dabs[0].Diameter, 1e-3f);
        Assert.Equal(10f, dabs[^1].Diameter, 0.5f);
        for (int i = 1; i < dabs.Count; i++)
            Assert.True(dabs[i].Diameter >= dabs[i - 1].Diameter - 1e-4f, "diameter must not shrink");
    }

    [Fact]
    public void LightPressure_ProducesDenserDabsThanFullPressure()
    {
        var brush = new BrushSettings { Diameter = 40f, MinSizeFraction = 0.1f };

        int Count(float pressure)
        {
            var dabs = new List<Dab>();
            var stroke = new StrokeInterpolator();
            stroke.Begin(new StrokePoint(Vector2.Zero, pressure), brush, dabs);
            stroke.Extend(new StrokePoint(new Vector2(200, 0), pressure), brush, dabs);
            return dabs.Count;
        }

        Assert.True(Count(0.1f) > Count(1f)); // smaller dabs -> smaller spacing -> more dabs
    }

    [Fact]
    public void Smoother_FirstSamplePasses_ThenMovesHalfwayWithAlphaHalf()
    {
        var smoother = new PressureSmoother(0.5f);

        Assert.Equal(1f, smoother.Smooth(1f));
        Assert.Equal(0.5f, smoother.Smooth(0f), 1e-5f);

        smoother.Reset();
        Assert.Equal(0f, smoother.Smooth(0f));
    }

    [Fact]
    public void Clone_CopiesPressureCurveByValue()
    {
        var original = new BrushSettings { PressureCurve = new PressureCurve(2f) };
        var copy = original.Clone();

        copy.PressureCurve = new PressureCurve(0.5f);

        Assert.Equal(2f, original.PressureCurve.Gamma);
    }
}

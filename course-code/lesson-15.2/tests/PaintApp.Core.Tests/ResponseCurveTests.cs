using System.Numerics;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class ResponseCurveTests
{
    [Fact]
    public void Linear_IsTheIdentity()
    {
        foreach (float x in new[] { 0f, 0.25f, 0.5f, 1f }) Assert.Equal(x, ResponseCurve.Linear.Evaluate(x), 1e-6f);
    }

    [Fact]
    public void Evaluate_ClampsItsInput_AndInterpolatesBetweenPoints()
    {
        var curve = ResponseCurve.FromPoints([new Vector2(0, 0), new Vector2(0.5f, 1f), new Vector2(1, 0.5f)]);
        Assert.Equal(0f, curve.Evaluate(-3f), 1e-6f);
        Assert.Equal(0.5f, curve.Evaluate(0.25f), 1e-6f);
        Assert.Equal(1f, curve.Evaluate(0.5f), 1e-6f);
        Assert.Equal(0.75f, curve.Evaluate(0.75f), 1e-6f);
        Assert.Equal(0.5f, curve.Evaluate(9f), 1e-6f);
    }

    [Fact]
    public void FromPoints_RejectsInvalidInput()
    {
        Assert.Throws<ArgumentException>(() => ResponseCurve.FromPoints([new Vector2(0, 0)]));
        Assert.Throws<ArgumentException>(() => ResponseCurve.FromPoints([new Vector2(0.1f, 0), new Vector2(1, 1)]));
        Assert.Throws<ArgumentException>(() => ResponseCurve.FromPoints([new Vector2(0, 0), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.6f), new Vector2(1, 1)]));
        Assert.Throws<ArgumentException>(() => ResponseCurve.FromPoints([new Vector2(0, 0), new Vector2(1, 1.5f)]));
    }

    [Fact]
    public void Presets_HaveTheExpectedShape()
    {
        Assert.Equal(0.25f, ResponseCurve.Preset(CurvePreset.EaseIn).Evaluate(0.5f), 1e-4f);
        Assert.Equal(0.75f, ResponseCurve.Preset(CurvePreset.EaseOut).Evaluate(0.5f), 1e-4f);
        Assert.Equal(0.5f, ResponseCurve.Preset(CurvePreset.SCurve).Evaluate(0.5f), 1e-4f);
        Assert.True(MathF.Abs(0.53f * 0.53f - ResponseCurve.Preset(CurvePreset.EaseIn).Evaluate(0.53f)) < 0.0011f); // approximation error bound
    }

    [Theory]
    [InlineData(1f)]
    [InlineData(2f)]
    [InlineData(3f)]
    public void Gamma_MatchesTheLesson4PressureCurve(float gamma)
    {
        var old = new PressureCurve(gamma);
        ResponseCurve curve = ResponseCurve.Gamma(gamma);
        for (float p = 0f; p <= 1f; p += 0.05f)
            Assert.Equal(old.Apply(p), curve.Evaluate(p), 0.004f);
    }
}

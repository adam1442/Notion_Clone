using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class ColorDynamicsTests
{
    private static readonly Vector3 Red = new(1f, 0f, 0f);
    private static readonly Vector3 Blue = new(0f, 0f, 1f);

    private static DabContext Ctx(float pressure = 1f, long index = 0, ulong seed = 1) =>
        new(new StrokePoint(Vector2.Zero, pressure), 0f, 0f, index, new DabRandom(seed));

    private static Vector3 Run(ColorDynamics cd, DabContext c, Vector3 color)
    {
        var draft = new DabDraft(Vector2.Zero, 10f, 1f, color);
        cd.Apply(ref draft, in c);
        return draft.Color;
    }

    private static ColorDynamics On() => new() { Enabled = true, Background = Blue };

    [Fact]
    public void Defaults_KeepTheForeground() => Assert.Equal(Red, Run(On(), Ctx(), Red));

    [Fact]
    public void HsvRoundTrip_IsStable()
    {
        foreach (Vector3 rgb in new[] { Red, new Vector3(0f, 1f, 0f), Blue, new Vector3(0.2f, 0.5f, 0.8f), new Vector3(0.9f, 0.7f, 0.1f), new Vector3(0.5f, 0.5f, 0.5f), Vector3.Zero, Vector3.One })
        {
            Vector3 back = ColorMath.HsvToRgb(ColorMath.RgbToHsv(rgb));
            Assert.Equal(rgb.X, back.X, 1e-4f);
            Assert.Equal(rgb.Y, back.Y, 1e-4f);
            Assert.Equal(rgb.Z, back.Z, 1e-4f);
        }
    }

    [Fact]
    public void Hsv_KnownValues()
    {
        Assert.Equal(new Vector3(0f, 1f, 1f), ColorMath.RgbToHsv(Red));
        Assert.Equal(1f / 3f, ColorMath.RgbToHsv(new Vector3(0f, 1f, 0f)).X, 1e-5f);
        Assert.Equal(2f / 3f, ColorMath.RgbToHsv(Blue).X, 1e-5f);
        Assert.Equal(0f, ColorMath.RgbToHsv(new Vector3(0.4f, 0.4f, 0.4f)).Y);
        Vector3 wrapped = ColorMath.HsvToRgb(new Vector3(1.0f, 1f, 1f)); // hue 1 == hue 0
        Assert.Equal(Red, wrapped);
    }

    [Fact]
    public void ForegroundBackgroundJitter_StaysBetweenTheTwoColors_AndUsesBoth()
    {
        ColorDynamics cd = On();
        cd.ForegroundBackground.Jitter = 1f;
        float minBlue = 1f, maxBlue = 0f;
        for (int i = 0; i < 2000; i++)
        {
            Vector3 c = Run(cd, Ctx(index: i), Red);
            Assert.Equal(1f, c.X + c.Z, 1e-4f);            // on the segment red -> blue
            minBlue = MathF.Min(minBlue, c.Z);
            maxBlue = MathF.Max(maxBlue, c.Z);
        }
        Assert.True(minBlue < 0.05f && maxBlue > 0.95f);
    }

    [Fact]
    public void ForegroundBackground_ControlledByPressure()
    {
        ColorDynamics cd = On();
        cd.ForegroundBackground.Control = ControlSource.Pressure;
        Assert.Equal(Blue, Run(cd, Ctx(pressure: 0f), Red));
        Assert.Equal(Red, Run(cd, Ctx(pressure: 1f), Red));
    }

    [Fact]
    public void HueJitter_MovesTheHue_KeepsSaturationAndValue_WithinTheRange()
    {
        ColorDynamics cd = On();
        cd.HueJitter = 0.2f;     // +-0.1 of the wheel = +-36 degrees
        bool moved = false;
        for (int i = 0; i < 1000; i++)
        {
            Vector3 hsv = ColorMath.RgbToHsv(Run(cd, Ctx(index: i), Red));
            float dh = hsv.X > 0.5f ? hsv.X - 1f : hsv.X;
            Assert.InRange(dh, -0.1f - 1e-4f, 0.1f + 1e-4f);
            Assert.Equal(1f, hsv.Y, 1e-3f);
            Assert.Equal(1f, hsv.Z, 1e-3f);
            moved |= MathF.Abs(dh) > 0.05f;
        }
        Assert.True(moved);
    }

    [Fact]
    public void SaturationAndBrightnessJitter_AreBoundedAndCentered()
    {
        var mid = new Vector3(0.6f, 0.4f, 0.3f);
        Vector3 baseHsv = ColorMath.RgbToHsv(mid);
        ColorDynamics cd = On();
        cd.SaturationJitter = 0.2f;
        cd.BrightnessJitter = 0.1f;
        double sumS = 0, sumV = 0;
        for (int i = 0; i < 5000; i++)
        {
            Vector3 hsv = ColorMath.RgbToHsv(Run(cd, Ctx(index: i), mid));
            Assert.InRange(hsv.Y, baseHsv.Y - 0.2f - 1e-3f, baseHsv.Y + 0.2f + 1e-3f);
            Assert.InRange(hsv.Z, baseHsv.Z - 0.1f - 1e-3f, baseHsv.Z + 0.1f + 1e-3f);
            sumS += hsv.Y;
            sumV += hsv.Z;
        }
        Assert.Equal(baseHsv.Y, sumS / 5000, 0.01);   // sd of the mean ~0.0016
        Assert.Equal(baseHsv.Z, sumV / 5000, 0.01);
    }

    [Fact]
    public void Purity_MinusOneIsGray_PlusOneIsFullySaturated()
    {
        var muted = new Vector3(0.6f, 0.4f, 0.3f);
        ColorDynamics gray = On();
        gray.Purity = -1f;
        Vector3 g = Run(gray, Ctx(), muted);
        Assert.Equal(g.X, g.Y, 1e-4f);
        Assert.Equal(g.Y, g.Z, 1e-4f);

        ColorDynamics vivid = On();
        vivid.Purity = 1f;
        Assert.Equal(1f, ColorMath.RgbToHsv(Run(vivid, Ctx(), muted)).Y, 1e-4f);
    }

    [Fact]
    public void PerStroke_GivesOneColorForEveryDab_PerTipGivesMany()
    {
        ColorDynamics cd = On();
        cd.HueJitter = 1f;

        var perTip = new HashSet<Vector3>();
        var perStroke = new HashSet<Vector3>();
        for (int i = 0; i < 50; i++)
        {
            cd.PerTip = true;
            perTip.Add(Run(cd, Ctx(index: i, seed: 9), Red));
            cd.PerTip = false;
            perStroke.Add(Run(cd, Ctx(index: i, seed: 9), Red));
        }
        Assert.True(perTip.Count > 40);
        Assert.Single(perStroke);
    }

    [Fact]
    public void PerStroke_ColorDependsOnTheSeed()
    {
        ColorDynamics cd = On();
        cd.HueJitter = 1f;
        cd.PerTip = false;
        Assert.NotEqual(Run(cd, Ctx(seed: 1), Red), Run(cd, Ctx(seed: 2), Red));
    }

    [Fact]
    public void ColorJitter_DoesNotChangeTheSizeJitter()
    {
        static List<Dab> Draw(bool withColor)
        {
            var brush = new BrushSettings { Diameter = 20f, Spacing = 0.2f };
            ShapeDynamics sd = brush.Get<ShapeDynamics>();
            sd.Enabled = true;
            sd.Size.Jitter = 0.6f;
            if (withColor)
            {
                ColorDynamics cd = brush.Get<ColorDynamics>();
                cd.Enabled = true;
                cd.HueJitter = 1f;
                cd.SaturationJitter = 1f;
            }
            var dabs = new List<Dab>();
            var s = new StrokeInterpolator();
            s.Begin(Vector2.Zero, brush, dabs, 3);
            s.Extend(new Vector2(60, 0), brush, dabs);
            return dabs;
        }

        Assert.True(Draw(false).Select(d => d.Diameter).SequenceEqual(Draw(true).Select(d => d.Diameter)));
    }

    [Fact]
    public void Pipeline_GivesEveryDabTheBrushColor()
    {
        var brush = new BrushSettings { Color = new Vector4(0.25f, 0.5f, 0.75f, 1f) };
        var dabs = new List<Dab>();
        new StrokeInterpolator().Begin(Vector2.Zero, brush, dabs, 1);
        Assert.Equal(new Vector3(0.25f, 0.5f, 0.75f), dabs[0].Color);
    }

    [Fact]
    public void Raster_UsesThePerDabColor()
    {
        var brush = new BrushSettings { Hardness = 1f };
        var raster = new CpuStrokeRaster(40, 40);
        raster.Draw(brush, [new Dab(new Vector2(20, 20), 20f, Color: new Vector3(1f, 0f, 0f))]);
        byte[] rgba = raster.ToRgba(Vector3.One);

        int i = (20 * 40 + 20) * 4;
        Assert.Equal(255, rgba[i]);
        Assert.Equal(0, rgba[i + 1]);
        Assert.Equal(0, rgba[i + 2]);
        Assert.Equal(255, rgba[0]);   // untouched corner stays white
        Assert.Equal(255, rgba[1]);
    }

    [Fact]
    public void Clone_DoesNotShareTheMixDynamics()
    {
        ColorDynamics a = On();
        ColorDynamics b = a.Clone();
        b.ForegroundBackground.Jitter = 0.7f;
        Assert.Equal(0f, a.ForegroundBackground.Jitter);
    }
}

using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Patterns;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class TextureTests
{
    private static BrushSettings Brush(Action<TextureBrush>? configure = null)
    {
        var brush = new BrushSettings { Diameter = 40, Spacing = 0.15f, Hardness = 1f, PressureControlsSize = false };
        if (configure is not null)
        {
            TextureBrush t = brush.Get<TextureBrush>();
            t.Enabled = true;
            configure(t);
        }
        return brush;
    }

    private static List<Dab> Stroke(BrushSettings brush, ulong seed = 1, float pressure = 1f)
    {
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(new StrokePoint(new Vector2(10, 30), pressure), brush, dabs, seed);
        for (float x = 14; x <= 300; x += 4) stroke.Extend(new StrokePoint(new Vector2(x, 30), pressure), brush, dabs);
        stroke.End();
        return dabs;
    }

    // ---- pattern ----

    [Fact]
    public void Pattern_WrapsInBothDirections()
    {
        var p = TexturePattern.Noise(16, 4, 3);
        Assert.Equal(p.At(15, 15), p.At(-1, -1));
        Assert.Equal(p.At(0, 0), p.At(16, 32));
        Assert.Equal(p.At(5, 7), p.At(5 + 16 * 3, 7 - 16 * 2));
    }

    [Fact]
    public void Pattern_RejectsWrongDataLength() =>
        Assert.Throws<ArgumentException>(() => new TexturePattern(2, 2, new byte[3]));

    [Fact]
    public void Noise_IsDeterministicAndSeedDependent()
    {
        Assert.Equal(TexturePattern.Noise(32, 4, 5).ToArray(), TexturePattern.Noise(32, 4, 5).ToArray());
        Assert.NotEqual(TexturePattern.Noise(32, 4, 5).ToArray(), TexturePattern.Noise(32, 4, 6).ToArray());
    }

    [Fact]
    public void Noise_UsesTheFullRange_AndTilesWithoutASeam()
    {
        var p = TexturePattern.Noise(64, 8, 1);
        byte[] bytes = p.ToArray();
        Assert.Equal(0, bytes.Min());
        Assert.Equal(255, bytes.Max());

        for (int y = 0; y < 64; y++) Assert.True(MathF.Abs(p.At(63, y) - p.At(64, y)) < 0.3f); // (63) next to (64 == 0)
        for (int x = 0; x < 64; x++) Assert.True(MathF.Abs(p.At(x, 63) - p.At(x, 64)) < 0.3f);
    }

    [Fact]
    public void BuiltInPatterns_HaveContrast()
    {
        foreach (TexturePattern p in new[] { TexturePattern.Weave(), TexturePattern.Dots() })
        {
            byte[] b = p.ToArray();
            Assert.True(b.Max() - b.Min() > 100);
        }
    }

    // ---- formulas ----

    [Theory]
    [InlineData(0f)]
    [InlineData(0.3f)]
    [InlineData(1f)]
    public void Tone_DefaultsAreIdentity(float raw) =>
        Assert.Equal(raw, TextureMath.Tone(raw, false, 0f, 0f), 5);

    [Fact]
    public void Tone_InvertBrightnessContrast()
    {
        Assert.Equal(0.7f, TextureMath.Tone(0.3f, true, 0f, 0f), 5);
        Assert.Equal(0.5f, TextureMath.Tone(0.3f, false, 0.2f, 0f), 5);
        Assert.Equal(0.8f, TextureMath.Tone(0.6f, false, 0f, 0.5f), 5); // gain (1+.5)/(1-.5) = 3
        Assert.Equal(0.5f, TextureMath.Tone(0.9f, false, 0f, -1f), 5);  // contrast -1: flat gray
        Assert.Equal(1f, TextureMath.Tone(0.9f, false, 0.9f, 0f));      // clamped
        Assert.Equal(0f, TextureMath.Tone(0.1f, false, -0.9f, 0f));
    }

    [Fact]
    public void Modulate_Multiply()
    {
        Assert.Equal(0.48f, TextureMath.Modulate(0.8f, 0.2f, 0.5f, TextureMode.Multiply), 5);
        Assert.Equal(0.8f, TextureMath.Modulate(0.8f, 1f, 1f, TextureMode.Multiply), 5);   // white texture: no change
        Assert.Equal(0.8f, TextureMath.Modulate(0.8f, 0f, 0f, TextureMode.Multiply), 5);   // depth 0: no change
        Assert.Equal(0f, TextureMath.Modulate(0.8f, 0f, 1f, TextureMode.Multiply), 5);     // black at full depth: gone
    }

    [Fact]
    public void Modulate_Subtract_NeverGoesNegative()
    {
        Assert.Equal(0.4f, TextureMath.Modulate(0.8f, 0.2f, 0.5f, TextureMode.Subtract), 5);
        Assert.Equal(0f, TextureMath.Modulate(0.3f, 0f, 1f, TextureMode.Subtract));
    }

    [Fact]
    public void Sample_ScaleStretchesTexels()
    {
        var p = new TexturePattern(4, 1, [0, 85, 170, 255]);
        Assert.Equal(0f, TextureMath.Sample(p, 0, 0, 2f));
        Assert.Equal(0f, TextureMath.Sample(p, 1, 0, 2f));
        Assert.Equal(85f / 255f, TextureMath.Sample(p, 2, 0, 2f), 5);
        Assert.Equal(85f / 255f, TextureMath.Sample(p, 3, 0, 2f), 5);
        Assert.Equal(0f, TextureMath.Sample(p, 8, 0, 2f)); // wraps after 4 texels = 8 px
    }

    // ---- parameter ----

    [Fact]
    public void Disabled_LeavesDabsUntextured()
    {
        BrushSettings brush = Brush(t => t.Depth = 1f);
        brush.Get<TextureBrush>().Enabled = false;
        Assert.All(Stroke(brush), d => Assert.Equal(0f, d.TextureDepth));
    }

    [Fact]
    public void Depth_IsBaseTimesControl()
    {
        Assert.All(Stroke(Brush(t => t.Depth = 0.6f)), d => Assert.Equal(0.6f, d.TextureDepth, 5));
        Assert.All(Stroke(Brush(t => { t.Depth = 0.6f; t.DepthControl.Control = ControlSource.Pressure; }), pressure: 0.5f),
            d => Assert.Equal(0.3f, d.TextureDepth, 3));
    }

    [Fact]
    public void DepthJitter_RespectsMinimum_AndIsReproducible()
    {
        BrushSettings brush = Brush(t => { t.DepthControl.Jitter = 1f; t.DepthControl.Minimum = 0.4f; });
        List<Dab> a = Stroke(brush, seed: 9);
        Assert.All(a, d => Assert.InRange(d.TextureDepth, 0.4f - 1e-5f, 1f));
        Assert.True(a.Min(d => d.TextureDepth) < 0.5f && a.Max(d => d.TextureDepth) > 0.9f);
        Assert.Equal(a, Stroke(brush, seed: 9));
        Assert.NotEqual(a, Stroke(brush, seed: 10));
    }

    [Fact]
    public void Texture_DoesNotChangeGeometryOrFlow()
    {
        var plain = Stroke(Brush());
        var textured = Stroke(Brush(t => { t.DepthControl.Jitter = 1f; }));
        Assert.Equal(plain.Select(d => (d.Position, d.Diameter, d.Flow, d.Opacity)), textured.Select(d => (d.Position, d.Diameter, d.Flow, d.Opacity)));
    }

    [Fact]
    public void Preset_ReplacesThePattern_ButCustomKeepsIt()
    {
        var t = new TextureBrush();
        TexturePattern noise = t.Pattern!;
        t.Preset = TexturePreset.Dots;
        Assert.NotSame(noise, t.Pattern);
        Assert.Equal(16, t.Pattern!.Width);

        var mine = new TexturePattern(2, 2, [0, 64, 128, 255]);
        t.Pattern = mine;
        t.Preset = TexturePreset.Custom;
        Assert.Same(mine, t.Pattern);
    }

    [Fact]
    public void Clone_DoesNotShareDepthControl_ButSharesThePattern()
    {
        var original = new TextureBrush { Enabled = true };
        TextureBrush copy = original.Clone();
        copy.DepthControl.Jitter = 0.7f;
        Assert.Equal(0f, original.DepthControl.Jitter);
        Assert.Same(original.Pattern, copy.Pattern);
    }

    // ---- CPU reference raster ----

    private static CpuStrokeRaster Render(BrushSettings brush, params Dab[] dabs)
    {
        var raster = new CpuStrokeRaster(120, 80);
        raster.Draw(brush, dabs);
        return raster;
    }

    [Fact]
    public void Raster_HardDabWithFullDepth_ShowsExactlyTheToneOfTheTexel()
    {
        BrushSettings brush = Brush(t => { t.Invert = false; t.Brightness = 0.1f; });
        TextureBrush t = brush.Get<TextureBrush>();
        CpuStrokeRaster raster = Render(brush, new Dab(new Vector2(60, 40), 40f, 1f, TextureDepth: 1f));

        foreach ((int x, int y) in new[] { (60, 40), (55, 38), (70, 45), (49, 33) })
        {
            float expected = TextureMath.Tone(t.Pattern!.At(x, y), false, 0.1f, 0f);
            Assert.Equal(expected, raster[x, y], 4);
        }
    }

    [Fact]
    public void Raster_TextureIsAnchoredToTheCanvas_NotToTheDab()
    {
        BrushSettings brush = Brush(_ => { });
        CpuStrokeRaster a = Render(brush, new Dab(new Vector2(50, 40), 40f, 1f, TextureDepth: 1f));
        CpuStrokeRaster b = Render(brush, new Dab(new Vector2(58, 43), 40f, 1f, TextureDepth: 1f));
        foreach ((int x, int y) in new[] { (55, 40), (60, 42), (50, 45) }) // inside both dabs
            Assert.Equal(a[x, y], b[x, y], 5);
    }

    [Fact]
    public void Raster_DepthZeroOrDisabled_EqualsAnUntexturedStroke()
    {
        BrushSettings plain = Brush();
        float expected = Render(plain, new Dab(new Vector2(60, 40), 40f, 0.7f)).TotalAlpha();

        BrushSettings zero = Brush(t => t.Depth = 0f);
        Assert.Equal(expected, Render(zero, Stroke(zero).Take(1).Select(d => d with { Position = new Vector2(60, 40), Flow = 0.7f }).ToArray()).TotalAlpha(), 3);

        BrushSettings off = Brush(_ => { });
        off.Get<TextureBrush>().Enabled = false;
        Assert.Equal(expected, Render(off, new Dab(new Vector2(60, 40), 40f, 0.7f, TextureDepth: 1f)).TotalAlpha(), 3);
    }

    [Fact]
    public void Raster_TextureRemovesPaint_AndSubtractRemovesMoreThanMultiplyOnDimDabs()
    {
        Dab dab = new(new Vector2(60, 40), 40f, 0.5f, TextureDepth: 1f);
        float none = Render(Brush(), dab with { TextureDepth = 0f }).TotalAlpha();
        float multiply = Render(Brush(_ => { }), dab).TotalAlpha();
        float subtract = Render(Brush(t => t.Mode = TextureMode.Subtract), dab).TotalAlpha();
        Assert.True(multiply < none);
        Assert.True(subtract < multiply); // at alpha 0.5: subtract takes (1-tone), multiply takes 0.5*(1-tone)
    }
}

using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 17b: the refactor must not change a single number. These tests pin the formulas at the new single point.</summary>
public class PixelCompositorTests
{
    private static Vector4 RandomPremultiplied(Random random)
    {
        float a = random.NextSingle();
        return new Vector4(random.NextSingle() * a, random.NextSingle() * a, random.NextSingle() * a, a);
    }

    [Fact]
    public void Over_KnownValues()
    {
        var s = new Vector4(0.5f, 0f, 0f, 0.5f);          // 50 % red, premultiplied
        var d = new Vector4(0f, 0f, 1f, 1f);              // opaque blue
        Vector4 r = PixelCompositor.Over(s, d);
        Assert.Equal(0.5f, r.X, 5);
        Assert.Equal(0f, r.Y, 5);
        Assert.Equal(0.5f, r.Z, 5);
        Assert.Equal(1f, r.W, 5);
    }

    [Fact]
    public void Over_EqualsTheOldFormulaAndTheScalarAlphaFormula_ForManyPixels()
    {
        var random = new Random(1701); // fixed seed: reproducible
        for (int i = 0; i < 500; i++)
        {
            Vector4 s = RandomPremultiplied(random), d = RandomPremultiplied(random);
            Vector4 r = PixelCompositor.Over(s, d);
            Assert.Equal(s + d * (1f - s.W), r);
            Assert.Equal(LayerCompositor.Over(s, d), r);
            Assert.Equal(AlphaMath.Over(s.W, d.W), r.W, 5);
        }
    }

    [Fact]
    public void Erase_RemovesTheDestinationInProportionToSourceAlpha()
    {
        var d = new Vector4(0.2f, 0.4f, 0.6f, 0.8f);
        Assert.Equal(d, PixelCompositor.Erase(new Vector4(0f, 0f, 0f, 0f), d));
        Assert.Equal(Vector4.Zero, PixelCompositor.Erase(new Vector4(0f, 0f, 0f, 1f), d));
        Vector4 half = PixelCompositor.Erase(new Vector4(0f, 0f, 0f, 0.25f), d);
        Assert.Equal(d * 0.75f, half);
    }

    [Fact]
    public void Apply_PicksTheFormulaByBrushMode_AndRejectsUnknownModes()
    {
        var s = new Vector4(0.3f, 0.1f, 0f, 0.5f);
        var d = new Vector4(0.1f, 0.2f, 0.3f, 0.4f);
        Assert.Equal(PixelCompositor.Over(s, d), PixelCompositor.Apply(BrushMode.Paint, s, d));
        Assert.Equal(PixelCompositor.Erase(s, d), PixelCompositor.Apply(BrushMode.Erase, s, d));
        Assert.Throws<ArgumentOutOfRangeException>(() => PixelCompositor.Apply((BrushMode)99, s, d));
    }

    [Fact]
    public void LayerPainter_GivesExactlyWhatThePixelCompositorSays()
    {
        const int w = 80, h = 40;
        var surface = (CpuLayerSurface)new CpuLayerSurfaceFactory().Create(w, h);
        var all = new PixelRect(0, 0, w, h);
        var backdrop = new Vector4(0.2f, 0.4f, 0.8f, 1f);
        surface.Fill(all, backdrop);
        var layer = new Layer(Guid.NewGuid(), "Test", surface);

        var brush = new BrushSettings { Diameter = 14, Hardness = 1f, PressureControlsSize = false, Opacity = 0.5f, Color = new Vector4(1f, 0f, 0f, 1f) };
        var dabs = new List<Dab>();
        var session = new StrokeSession();
        session.Begin(new StrokePoint(new Vector2(10, 20), 1f), brush, dabs, 7);
        for (float x = 14; x <= 70; x += 4) session.Extend(new StrokePoint(new Vector2(x, 20), 1f), brush, dabs);
        session.End(brush, dabs);
        var raster = new CpuStrokeRaster(w, h);
        raster.Draw(brush, dabs);

        StrokeCommit commit = LayerPainter.Commit(layer, raster, brush, all);
        Assert.Equal(StrokeCommitStatus.Committed, commit.Status);

        Vector4[] stroke = raster.ToPremultiplied(brush.Opacity);
        Vector4 expected = PixelCompositor.Over(stroke[20 * w + 40], backdrop);
        Vector4 actual = surface.Pixel(40, 20);
        Assert.InRange(Vector4.Distance(expected, actual), 0f, 2f / 255f);
        Assert.Equal(backdrop.X, surface.Pixel(40, 2).X, 2);   // far from the stroke: untouched
    }
}

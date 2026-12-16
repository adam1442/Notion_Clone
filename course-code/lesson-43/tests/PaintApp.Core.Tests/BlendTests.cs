using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Presets;
using PaintApp.Core.Preview;
using PaintApp.Rendering;

namespace PaintApp.Core.Tests;

public class BlendTests
{
    private const int W = 80;
    private const int H = 40;
    private static readonly PixelRect All = new(0, 0, W, H);

    private static readonly BlendMode[] Modes = Enum.GetValues<BlendMode>();

    private static Vector3 RandomColor(Random random) => new(random.NextSingle(), random.NextSingle(), random.NextSingle());

    private static Vector4 RandomPremultiplied(Random random)
    {
        float a = random.NextSingle();
        return new Vector4(random.NextSingle() * a, random.NextSingle() * a, random.NextSingle() * a, a);
    }

    private static void AssertNear(Vector4 expected, Vector4 actual, float tolerance = 0.012f) =>
        Assert.True(Vector4.Distance(expected, actual) <= tolerance, $"expected {expected} but got {actual}");

    // ---- the formulas, one value each (hand-computed from the W3C definitions) ----

    [Theory]
    [InlineData(BlendMode.Multiply, 0.5f, 0.4f, 0.2f)]
    [InlineData(BlendMode.Screen, 0.5f, 0.4f, 0.7f)]
    [InlineData(BlendMode.Overlay, 0.25f, 0.6f, 0.3f)]       // = HardLight(cs, cb) = 0.6 * 2 * 0.25
    [InlineData(BlendMode.Darken, 0.3f, 0.7f, 0.3f)]
    [InlineData(BlendMode.Lighten, 0.3f, 0.7f, 0.7f)]
    [InlineData(BlendMode.ColorDodge, 0.25f, 0.5f, 0.5f)]    // 0.25 / (1 - 0.5)
    [InlineData(BlendMode.ColorDodge, 0f, 0.9f, 0f)]         // black stays black
    [InlineData(BlendMode.ColorDodge, 0.4f, 1f, 1f)]
    [InlineData(BlendMode.ColorBurn, 0.75f, 0.5f, 0.5f)]     // 1 - 0.25 / 0.5
    [InlineData(BlendMode.ColorBurn, 1f, 0.2f, 1f)]          // white stays white
    [InlineData(BlendMode.ColorBurn, 0.6f, 0f, 0f)]
    [InlineData(BlendMode.HardLight, 0.5f, 0.25f, 0.25f)]
    [InlineData(BlendMode.HardLight, 0.5f, 0.75f, 0.75f)]    // Screen(0.5, 0.5)
    [InlineData(BlendMode.SoftLight, 0.5f, 0.5f, 0.5f)]
    [InlineData(BlendMode.SoftLight, 0.5f, 0f, 0.25f)]       // 0.5 - 1 * 0.5 * 0.5
    [InlineData(BlendMode.SoftLight, 0.25f, 1f, 0.5f)]       // D(0.25) = 0.5, the polynomial and sqrt branches meet
    [InlineData(BlendMode.Difference, 0.8f, 0.3f, 0.5f)]
    [InlineData(BlendMode.Exclusion, 0.2f, 0.6f, 0.56f)]
    public void SeparableModes_KnownValues(BlendMode mode, float cb, float cs, float expected) =>
        Assert.Equal(expected, BlendMath.Channel(mode, cb, cs), 5);

    [Fact]
    public void NeutralColors_LeaveTheBackdropUnchanged()
    {
        var random = new Random(18);
        for (int i = 0; i < 300; i++)
        {
            float cb = random.NextSingle();
            Assert.Equal(cb, BlendMath.Channel(BlendMode.Multiply, cb, 1f), 5);    // white
            Assert.Equal(cb, BlendMath.Channel(BlendMode.Screen, cb, 0f), 5);      // black
            Assert.Equal(cb, BlendMath.Channel(BlendMode.Darken, cb, 1f), 5);
            Assert.Equal(cb, BlendMath.Channel(BlendMode.Lighten, cb, 0f), 5);
            Assert.Equal(cb, BlendMath.Channel(BlendMode.Difference, cb, 0f), 5);
            Assert.Equal(cb, BlendMath.Channel(BlendMode.Exclusion, cb, 0f), 5);
            Assert.Equal(cb, BlendMath.Channel(BlendMode.SoftLight, cb, 0.5f), 5); // 50 % gray
            Assert.Equal(cb, BlendMath.Channel(BlendMode.ColorDodge, cb, 0f), 5);
            Assert.Equal(cb, BlendMath.Channel(BlendMode.ColorBurn, cb, 1f), 5);
        }
    }

    [Fact]
    public void Overlay_IsHardLightWithSwappedArguments()
    {
        var random = new Random(19);
        for (int i = 0; i < 300; i++)
        {
            float cb = random.NextSingle(), cs = random.NextSingle();
            Assert.Equal(BlendMath.Channel(BlendMode.HardLight, cs, cb), BlendMath.Channel(BlendMode.Overlay, cb, cs), 6);
        }
    }

    [Fact]
    public void NonSeparableModes_RejectedByTheChannelFunction()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => BlendMath.Channel(BlendMode.Hue, 0.5f, 0.5f));
        Assert.False(BlendMath.IsSeparable(BlendMode.Color));
        Assert.True(BlendMath.IsSeparable(BlendMode.Multiply));
    }

    // ---- the range of every mode ----

    [Fact]
    public void EveryMode_StaysInsideTheColorCube()
    {
        var random = new Random(20);
        foreach (BlendMode mode in Modes)
        {
            for (int i = 0; i < 2000; i++)
            {
                Vector3 r = BlendMath.Blend(mode, RandomColor(random), RandomColor(random));
                Assert.True(r.X >= -1e-4f && r.Y >= -1e-4f && r.Z >= -1e-4f && r.X <= 1.0001f && r.Y <= 1.0001f && r.Z <= 1.0001f, $"{mode}: {r}");
            }
        }
    }

    // ---- non-separable modes: what each one promises ----

    [Fact]
    public void LuminosityAndColor_KeepTheLuminosityTheyPromise()
    {
        var random = new Random(21);
        for (int i = 0; i < 1000; i++)
        {
            Vector3 cb = RandomColor(random), cs = RandomColor(random);
            Assert.Equal(BlendMath.Lum(cs), BlendMath.Lum(BlendMath.Blend(BlendMode.Luminosity, cb, cs)), 3);
            Assert.Equal(BlendMath.Lum(cb), BlendMath.Lum(BlendMath.Blend(BlendMode.Color, cb, cs)), 3);
            Assert.Equal(BlendMath.Lum(cb), BlendMath.Lum(BlendMath.Blend(BlendMode.Hue, cb, cs)), 3);
            Assert.Equal(BlendMath.Lum(cb), BlendMath.Lum(BlendMath.Blend(BlendMode.Saturation, cb, cs)), 3);
        }
    }

    [Fact]
    public void Saturation_OnAGrayBackdrop_ChangesNothing_AndGraySourceDesaturates()
    {
        var gray = new Vector3(0.4f);
        Vector3 r = BlendMath.Blend(BlendMode.Saturation, gray, new Vector3(1f, 0f, 0f));
        Assert.True(Vector3.Distance(gray, r) < 1e-5f);

        Vector3 cb = new(0.9f, 0.3f, 0.1f);
        Vector3 desat = BlendMath.Blend(BlendMode.Color, cb, new Vector3(0.5f));  // a gray source has no hue and no saturation
        Assert.Equal(desat.X, desat.Y, 5);
        Assert.Equal(desat.Y, desat.Z, 5);
        Assert.Equal(BlendMath.Lum(cb), desat.X, 4);
    }

    [Fact]
    public void SetSat_GivesTheRequestedSaturation_AndZeroForFlatColors()
    {
        Vector3 c = BlendMath.SetSat(new Vector3(0.2f, 0.5f, 0.8f), 0.3f);
        Assert.Equal(0.3f, BlendMath.Sat(c), 5);
        Assert.Equal(0f, Math.Min(c.X, Math.Min(c.Y, c.Z)), 5);
        Assert.Equal(Vector3.Zero, BlendMath.SetSat(new Vector3(0.6f), 0.9f));
    }

    // ---- compositing a pixel with alpha ----

    [Fact]
    public void Normal_IsExactlyThePlainOver_ForManyPixels()
    {
        var random = new Random(22);
        for (int i = 0; i < 500; i++)
        {
            Vector4 s = RandomPremultiplied(random), d = RandomPremultiplied(random);
            Assert.Equal(PixelCompositor.Over(s, d), PixelCompositor.Composite(BlendMode.Normal, s, d));
        }
    }

    [Fact]
    public void ResultAlpha_NeverDependsOnTheMode_AndColorNeverExceedsAlpha()
    {
        var random = new Random(23);
        foreach (BlendMode mode in Modes)
        {
            for (int i = 0; i < 500; i++)
            {
                Vector4 s = RandomPremultiplied(random), d = RandomPremultiplied(random);
                Vector4 r = PixelCompositor.Composite(mode, s, d);
                Assert.Equal(AlphaMath.Over(s.W, d.W), r.W, 5);
                Assert.True(r.X <= r.W + 1e-4f && r.Y <= r.W + 1e-4f && r.Z <= r.W + 1e-4f && r.X >= -1e-4f && r.Y >= -1e-4f && r.Z >= -1e-4f, $"{mode}: {r}");
            }
        }
    }

    [Fact]
    public void TransparentBackdrop_OrTransparentSource_MakeTheModeIrrelevant()
    {
        var random = new Random(24);
        foreach (BlendMode mode in Modes)
        {
            Vector4 s = RandomPremultiplied(random), d = RandomPremultiplied(random);
            Assert.Equal(s, PixelCompositor.Composite(mode, s, Vector4.Zero));
            Assert.Equal(d, PixelCompositor.Composite(mode, Vector4.Zero, d));
        }
    }

    [Fact]
    public void OpaqueOnOpaque_IsExactlyTheMixingFunction()
    {
        var random = new Random(25);
        foreach (BlendMode mode in Modes)
        {
            Vector3 cb = RandomColor(random), cs = RandomColor(random);
            Vector4 r = PixelCompositor.Composite(mode, new Vector4(cs, 1f), new Vector4(cb, 1f));
            Vector3 expected = BlendMath.Blend(mode, cb, cs);
            Assert.True(Vector3.Distance(expected, new Vector3(r.X, r.Y, r.Z)) < 1e-5f, mode.ToString());
            Assert.Equal(1f, r.W, 5);
        }
    }

    [Fact]
    public void Multiply_HalfTransparentRed_OnOpaqueBackdrop_HandComputed()
    {
        // Cs = (1,0,0) alpha .5 -> premultiplied (.5,0,0,.5); backdrop opaque (.5,.5,1).
        // B = Cb*Cs = (.5,0,0).  co = s.rgb*(1-1) + d.rgb*(1-.5) + .5*1*B = (.25,.25,.5) + (.25,0,0)
        Vector4 r = PixelCompositor.Composite(BlendMode.Multiply, new Vector4(0.5f, 0f, 0f, 0.5f), new Vector4(0.5f, 0.5f, 1f, 1f));
        AssertNear(new Vector4(0.5f, 0.25f, 0.5f, 1f), r, 1e-5f);
    }

    [Fact]
    public void Apply_EraseIgnoresTheBlendMode()
    {
        var s = new Vector4(0.2f, 0.1f, 0f, 0.5f);
        var d = new Vector4(0.3f, 0.3f, 0.3f, 0.6f);
        foreach (BlendMode mode in Modes) Assert.Equal(PixelCompositor.Erase(s, d), PixelCompositor.Apply(BrushMode.Erase, mode, s, d));
        Assert.Equal(PixelCompositor.Composite(BlendMode.Screen, s, d), PixelCompositor.Apply(BrushMode.Paint, BlendMode.Screen, s, d));
    }

    // ---- layers ----

    private static (LayerEditor Editor, UndoStack History, LayerStack Stack) NewDocument()
    {
        var stack = new LayerStack();
        var history = new UndoStack();
        var editor = new LayerEditor(stack, history, new CpuLayerSurfaceFactory(), new CanvasSize(W, H));
        editor.AddLayer("Background");
        return (editor, history, stack);
    }

    private static CpuLayerSurface Px(Layer layer) => (CpuLayerSurface)layer.Surface;

    [Fact]
    public void LayerBlendMode_AppliesAfterOpacity_InTheFlattenedPicture()
    {
        var (editor, _, stack) = NewDocument();
        Px(stack[0]).Fill(All, new Vector4(0.5f, 0.5f, 1f, 1f));
        Layer top = editor.AddLayer();
        Px(top).Fill(All, new Vector4(1f, 0f, 0f, 1f));
        editor.SetOpacity(top, 0.5f);
        editor.SetBlendMode(top, BlendMode.Multiply);

        AssertNear(new Vector4(0.5f, 0.25f, 0.5f, 1f), LayerCompositor.FlattenPixel(stack.Layers, 3, 3));   // same numbers as the hand-computed test
    }

    [Fact]
    public void SetBlendMode_IsUndoable_AndSameValueMakesNoHistoryStep_AndDuplicateKeepsIt()
    {
        var (editor, history, stack) = NewDocument();
        Layer layer = stack[0];
        Assert.Equal(BlendMode.Normal, layer.BlendMode);
        Assert.False(editor.SetBlendMode(layer, BlendMode.Normal));

        Assert.True(editor.SetBlendMode(layer, BlendMode.Overlay));
        Assert.Equal(BlendMode.Overlay, editor.Duplicate(layer).BlendMode);
        Assert.True(history.Undo());                       // undoes the duplicate
        Assert.True(history.Undo());                       // undoes the mode
        Assert.Equal(BlendMode.Normal, layer.BlendMode);
        Assert.True(history.Redo());
        Assert.Equal(BlendMode.Overlay, layer.BlendMode);
    }

    [Fact]
    public void MergeDown_UsesTheTopLayersBlendMode()
    {
        var (editor, history, stack) = NewDocument();
        Px(stack[0]).Fill(All, new Vector4(0.5f, 0.5f, 1f, 1f));
        Layer top = editor.AddLayer();
        Px(top).Fill(All, new Vector4(1f, 0f, 0f, 1f));
        editor.SetBlendMode(top, BlendMode.Multiply);

        Assert.NotNull(CpuLayerMerge.MergeDown(stack, history, top));
        AssertNear(new Vector4(0.5f, 0f, 0f, 1f), Px(stack[0]).Pixel(5, 5));
    }

    // ---- the brush ----

    private static (CpuStrokeRaster Raster, PixelRect Dirty) Stroke(BrushSettings brush)
    {
        var dabs = new List<Dab>();
        var session = new StrokeSession();
        session.Begin(new StrokePoint(new Vector2(10, 20), 1f), brush, dabs, 7);
        for (float x = 14; x <= 70; x += 4) session.Extend(new StrokePoint(new Vector2(x, 20), 1f), brush, dabs);
        session.End(brush, dabs);
        var raster = new CpuStrokeRaster(W, H);
        raster.Draw(brush, dabs);
        return (raster, All);
    }

    private static BrushSettings RedBrush(BrushMode mode = BrushMode.Paint) =>
        new() { Diameter = 14, Hardness = 1f, PressureControlsSize = false, Color = new Vector4(1f, 0f, 0f, 1f), Mode = mode };

    [Fact]
    public void BrushBlendMode_Multiply_PaintsOnTheLayer_AndNormalStillCovers()
    {
        var (editor, _, stack) = NewDocument();
        Px(stack[0]).Fill(All, new Vector4(0.5f, 0.5f, 0.5f, 1f));

        BrushSettings multiply = RedBrush();
        StrokeBlend blend = multiply.Get<StrokeBlend>();
        blend.Enabled = true; blend.Mode = BlendMode.Multiply;
        var (raster, dirty) = Stroke(multiply);
        Assert.Equal(StrokeCommitStatus.Committed, LayerPainter.Commit(stack.Active, raster, multiply, dirty).Status);
        AssertNear(new Vector4(0.5f, 0f, 0f, 1f), Px(stack[0]).Pixel(40, 20));           // gray * red
        AssertNear(new Vector4(0.5f, 0.5f, 0.5f, 1f), Px(stack[0]).Pixel(40, 2));        // far from the stroke

        blend.Enabled = false;                                                            // disabled group = Normal
        var (raster2, dirty2) = Stroke(multiply);
        LayerPainter.Commit(stack.Active, raster2, multiply, dirty2);
        AssertNear(new Vector4(1f, 0f, 0f, 1f), Px(stack[0]).Pixel(40, 20));
        Assert.Equal(BlendMode.Normal, StrokeBlend.ModeOf(new BrushSettings()));          // no group at all = Normal
    }

    [Fact]
    public void EraseIgnoresTheBrushBlendMode()
    {
        var (_, _, stack) = NewDocument();
        Px(stack[0]).Fill(All, new Vector4(0.2f, 0.4f, 0.8f, 1f));
        BrushSettings eraser = RedBrush(BrushMode.Erase);
        StrokeBlend blend = eraser.Get<StrokeBlend>();
        blend.Enabled = true; blend.Mode = BlendMode.Multiply;
        var (raster, dirty) = Stroke(eraser);
        LayerPainter.Commit(stack.Active, raster, eraser, dirty);
        Assert.Equal(0f, Px(stack[0]).Pixel(40, 20).W, 2);
    }

    [Fact]
    public void BrushBlendMode_IsSavedInPresets_WithoutAnyChangeInThePresetCode()
    {
        var brush = new BrushSettings();
        StrokeBlend blend = brush.Get<StrokeBlend>();
        blend.Enabled = true; blend.Mode = BlendMode.SoftLight;

        PresetLoadResult loaded = PresetJson.Read(PresetJson.Write(new BrushPreset("Soft", "Test", brush)));
        Assert.Empty(loaded.Warnings);
        StrokeBlend back = loaded.Preset.Brush.Parameters.TryGet<StrokeBlend>()!;
        Assert.True(back.Enabled);
        Assert.Equal(BlendMode.SoftLight, back.Mode);
        Assert.Empty(PresetCodec.Skipped(typeof(StrokeBlend)));
    }

    // ---- the contract between the enum and the shader ----

    [Fact]
    public void Enum_IsContiguousFromZero_AndTheShaderHasABranchForEveryMode()
    {
        Assert.Equal(Enumerable.Range(0, Modes.Length), Modes.Select(m => (int)m).Order());
        Assert.Equal(16, Modes.Length);

        string glsl = BlendGlsl.Source;
        Assert.Contains("compositePremul", glsl);
        foreach (BlendMode mode in Modes)
        {
            if (mode == BlendMode.Normal) continue;
            int n = (int)mode;
            Assert.True(glsl.Contains($"case {n}:") || glsl.Contains($"mode == {n})"), $"{mode} is missing in BlendGlsl");
        }
    }
}

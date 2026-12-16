using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Brushes.Patterns;
using PaintApp.Core.Compositing;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class BrushFinishTests
{
    private static BrushSettings Brush() => new() { Diameter = 20, Spacing = 0.25f, Hardness = 1f, PressureControlsSize = false };

    private static List<Dab> Line(BrushSettings brush, ulong seed = 5)
    {
        var session = new StrokeSession();
        var dabs = new List<Dab>();
        session.Begin(new StrokePoint(new Vector2(30, 40)), brush, dabs, seed);
        session.Extend(new StrokePoint(new Vector2(170, 40)), brush, dabs);
        session.End(brush, dabs);
        return dabs;
    }

    private static AlphaPlane Square(int size, int from, int to)
    {
        var plane = new AlphaPlane(size, size);
        for (int y = from; y < to; y++)
        for (int x = from; x < to; x++) plane.Data[y * size + x] = 1f;
        return plane;
    }

    // ---- Wet Edges ----

    [Fact]
    public void WetEdges_NeighborhoodMatchesBruteForce_IncludingBorders()
    {
        var plane = new AlphaPlane(13, 9);
        var rng = new Random(3);
        for (int i = 0; i < plane.Data.Length; i++) plane.Data[i] = (float)rng.NextDouble();

        float[] mean = WetEdgesMath.Neighborhood(plane, 2);
        foreach ((int x, int y) in new[] { (0, 0), (12, 8), (6, 4), (0, 5), (11, 0) })
        {
            double sum = 0;
            for (int dy = -2; dy <= 2; dy++)
            for (int dx = -2; dx <= 2; dx++) sum += plane.At(x + dx, y + dy);
            Assert.Equal(sum / 25.0, mean[y * 13 + x], 4);
        }
    }

    [Fact]
    public void WetEdges_StrengthZero_IsTheIdentity()
    {
        AlphaPlane plane = Square(40, 10, 30);
        float[] before = [.. plane.Data];
        new WetEdges { Enabled = true, Strength = 0f }.Apply(plane);
        Assert.Equal(before, plane.Data);
    }

    [Fact]
    public void WetEdges_KeepsTheRim_AndThinsTheInterior()
    {
        AlphaPlane plane = Square(40, 10, 30);
        new WetEdges { Enabled = true, Strength = 1f, Radius = 4 }.Apply(plane);

        float rim = plane.At(10, 20);      // on the border: rho is a little above 0.5
        float near = plane.At(12, 20);
        float inside = plane.At(20, 20);   // more than 4 px from every edge: rho = 1
        Assert.True(rim > 0.95f, $"rim {rim}");
        Assert.True(near < rim && near > inside, $"{rim} {near} {inside}");
        Assert.Equal(1f - WetEdgesMath.MaxThinning, inside, 3);
        Assert.Equal(0f, plane.At(5, 5)); // empty stays empty
    }

    [Fact]
    public void WetEdges_FaintPaint_IsNotThinned()
    {
        var raster = new CpuStrokeRaster(80, 80);
        BrushSettings brush = Brush();
        brush.Flow = 1f;
        brush.Parameters.Set(new WetEdges { Enabled = true, Strength = 1f });
        raster.Draw(brush, [new Dab(new Vector2(40, 40), 40f, Flow: 0.2f)]);

        Assert.Equal(0.2f, raster.FinalAlpha().At(40, 40), 3); // rho <= 0.2 < 0.5, so the scale is exactly 1
    }

    [Fact]
    public void WetEdges_OnAStroke_RingIsDenserThanTheMiddle_AndNoPaintAppears()
    {
        BrushSettings brush = Brush();
        brush.Diameter = 30;
        brush.Hardness = 0.3f;
        brush.Parameters.Set(new WetEdges { Enabled = true, Strength = 1f, Radius = 5 });
        var raster = new CpuStrokeRaster(200, 80);
        raster.Draw(brush, Line(brush));

        AlphaPlane after = raster.FinalAlpha();
        Assert.True(after.At(100, 40) < raster[100, 40] - 0.3f);
        for (int y = 0; y < 80; y++)
        for (int x = 0; x < 200; x++) Assert.True(after.At(x, y) <= raster[x, y] + 1e-6f);
    }

    [Fact]
    public void WetEdges_ScaleIsMonotonicAndBounded()
    {
        float previous = 2f;
        for (float rho = 0f; rho <= 1.0001f; rho += 0.05f)
        {
            float s = WetEdgesMath.Scale(rho, 0.7f);
            Assert.InRange(s, 1f - 0.7f * WetEdgesMath.MaxThinning - 1e-6f, 1f + 1e-6f);
            Assert.True(s <= previous + 1e-6f);
            previous = s;
        }
    }

    [Fact]
    public void WetEdges_PropertiesAreClamped()
    {
        var w = new WetEdges { Strength = 7f, Radius = 99 };
        Assert.Equal(1f, w.Strength);
        Assert.Equal(8, w.Radius);
        w.Radius = -3;
        Assert.Equal(1, w.Radius);
    }

    // ---- Noise ----

    [Fact]
    public void Noise_Perturb_LeavesEmptyAndFullPixelsAlone_AndIsBounded()
    {
        foreach (float u in new[] { 0f, 0.3f, 0.99f })
        {
            Assert.Equal(0f, NoiseMath.Perturb(0f, 1f, u));
            Assert.Equal(1f, NoiseMath.Perturb(1f, 1f, u));
        }

        Assert.Equal(0.5f, NoiseMath.Perturb(0.5f, 0f, 0.9f));            // amount 0 = identity
        Assert.Equal(1f, NoiseMath.Perturb(0.5f, 1f, 1f), 3);              // largest change: +amount at a = 0.5
        Assert.Equal(0f, NoiseMath.Perturb(0.5f, 1f, 0f), 3);
        Assert.Equal(0.5f, NoiseMath.Perturb(0.5f, 1f, 0.5f), 3);          // u = 0.5 is "no change"
    }

    [Fact]
    public void Noise_Hash_IsDeterministicUniformAndDependsOnTheSeed()
    {
        Assert.Equal(NoiseMath.Hash(7, 3, 4), NoiseMath.Hash(7, 3, 4));
        Assert.NotEqual(NoiseMath.Hash(7, 3, 4), NoiseMath.Hash(8, 3, 4));

        double sum = 0;
        int n = 0;
        for (int y = 0; y < 100; y++)
        for (int x = 0; x < 100; x++)
        {
            float u = NoiseMath.Hash(12345, x, y);
            Assert.InRange(u, 0f, 0.99999994f);
            sum += u;
            n++;
        }

        Assert.InRange(sum / n, 0.48, 0.52);
    }

    [Fact]
    public void Noise_GivesEveryDabItsOwnSeed_AndOnlyWhenEnabled()
    {
        BrushSettings brush = Brush();
        brush.Parameters.Set(new NoiseBrush { Enabled = true, Amount = 0.5f });
        List<Dab> dabs = Line(brush);
        Assert.All(dabs, d => Assert.InRange(d.NoiseSeed, 0f, 1f));
        Assert.True(dabs.Select(d => d.NoiseSeed).Distinct().Count() > dabs.Count * 0.9);
        Assert.Equal(dabs, Line(brush)); // repeatable with the same stroke seed

        BrushSettings off = Brush();
        off.Parameters.Set(new NoiseBrush { Enabled = false });
        Assert.All(Line(off), d => Assert.Equal(-1f, d.NoiseSeed));

        BrushSettings zero = Brush();
        zero.Parameters.Set(new NoiseBrush { Enabled = true, Amount = 0f });
        Assert.All(Line(zero), d => Assert.Equal(-1f, d.NoiseSeed));
    }

    [Fact]
    public void Noise_OnTheRaster_ChangesSoftEdgesOnly()
    {
        BrushSettings plain = Brush();
        plain.Hardness = 0.2f;
        plain.Spacing = 0.8f;
        BrushSettings noisy = plain.Clone();
        noisy.Parameters.Set(new NoiseBrush { Enabled = true, Amount = 1f });

        var a = new CpuStrokeRaster(200, 80);
        var b = new CpuStrokeRaster(200, 80);
        a.Draw(plain, Line(plain));
        b.Draw(noisy, Line(noisy));

        int changed = 0;
        for (int y = 0; y < 80; y++)
        for (int x = 0; x < 200; x++)
        {
            if (Math.Abs(a[x, y] - b[x, y]) > 1e-4f) changed++;
            if (a[x, y] == 0f) Assert.Equal(0f, b[x, y]); // noise never creates paint where there was none
        }

        Assert.True(changed > 200, $"changed {changed}");

        var c = new CpuStrokeRaster(200, 80);
        c.Draw(noisy, Line(noisy));
        Assert.Equal(b.ToRgba(Vector3.One), c.ToRgba(Vector3.One)); // same seed, same grain
    }

    // ---- Build-up ----

    [Fact]
    public void BuildUp_StillPointer_RaisesAlphaLikeRepeatedDabs()
    {
        BrushSettings brush = Brush();
        brush.Parameters.Set(new BuildUp { Enabled = true, Rate = 10f, Delay = 0f });

        var session = new StrokeSession();
        var dabs = new List<Dab>();
        session.Begin(new StrokePoint(new Vector2(50, 50)), brush, dabs, 1);
        dabs[0] = dabs[0] with { Flow = 0.2f };
        var raster0 = new CpuStrokeRaster(100, 100);
        raster0.Draw(brush, dabs);
        Assert.Equal(0.2f, raster0[50, 50], 3);

        var held = new List<Dab>();
        Assert.Equal(10, session.Tick(1f, brush, held));
        List<Dab> all = [dabs[0], .. held.Select(d => d with { Flow = 0.2f })];
        var raster = new CpuStrokeRaster(100, 100);
        raster.Draw(brush, all);
        Assert.Equal(AlphaMath.Accumulate(0.2f, 11), raster[50, 50], 3);
    }

    [Fact]
    public void BuildUp_PropertiesAreClamped()
    {
        var b = new BuildUp { Rate = 1000f, Delay = -1f };
        Assert.Equal(60f, b.RatePerSecond);
        Assert.Equal(0f, b.DelaySeconds);
    }

    // ---- Brush Pose ----

    [Fact]
    public void Pose_OverridesOnlyTheChosenChannels()
    {
        var pose = new BrushPose { Enabled = true, OverridePressure = true, Pressure = 0.4f, OverrideRotation = true, RotationDegrees = 90f };
        StrokePoint input = new(new Vector2(3, 4), 0.9f, 0.7f, 0.1f);
        StrokePoint output = pose.Filter(input);

        Assert.Equal(new Vector2(3, 4), output.Position);
        Assert.Equal(0.4f, output.Pressure);
        Assert.Equal(0.7f, output.Tilt);                       // not overridden
        Assert.Equal(MathF.PI / 2f, output.Rotation, 5);
    }

    [Fact]
    public void Pose_ClampsAndWraps()
    {
        var pose = new BrushPose { Pressure = 4f, Tilt = -1f, RotationDegrees = -90f };
        Assert.Equal(1f, pose.Pressure);
        Assert.Equal(0f, pose.Tilt);
        Assert.Equal(270f, pose.RotationDegrees);
        pose.RotationDegrees = 725f;
        Assert.Equal(5f, pose.RotationDegrees, 3);
    }

    [Fact]
    public void Pose_InASession_MakesVaryingPressureConstant()
    {
        BrushSettings brush = new() { Diameter = 20, Spacing = 0.25f, Hardness = 1f, PressureControlsSize = true, MinSizeFraction = 0.1f };
        brush.Parameters.Set(new BrushPose { Enabled = true, OverridePressure = true, Pressure = 0.5f });

        var session = new StrokeSession();
        var dabs = new List<Dab>();
        session.Begin(new StrokePoint(new Vector2(10, 10), 0.1f), brush, dabs, 1);
        for (int i = 1; i <= 20; i++) session.Extend(new StrokePoint(new Vector2(10 + i * 8, 10), i / 20f), brush, dabs);
        session.End(brush, dabs);

        float expected = brush.DiameterAt(0.5f);
        Assert.All(dabs, d => Assert.Equal(expected, d.Diameter, 3));
    }

    // ---- Protect Texture (BrushSelector) ----

    private static BrushSettings Textured(TexturePreset preset, float scale, float depth, bool enabled = true)
    {
        BrushSettings b = Brush();
        b.Parameters.Set(new TextureBrush { Enabled = enabled, Preset = preset, Scale = scale, Depth = depth, Mode = TextureMode.Subtract });
        return b;
    }

    [Fact]
    public void Protect_Off_TakesThePresetAsIs()
    {
        var selector = new BrushSelector(Textured(TexturePreset.Dots, 2f, 1f));
        BrushSettings preset = Textured(TexturePreset.Weave, 4f, 0.3f);
        TextureBrush t = selector.Select(preset).Parameters.TryGet<TextureBrush>()!;

        Assert.Equal(TexturePreset.Weave, t.Preset);
        Assert.Equal(4f, t.Scale);
    }

    [Fact]
    public void Protect_On_KeepsPatternAndScale_ButTheDepthAndModeOfThePreset()
    {
        var selector = new BrushSelector(Textured(TexturePreset.Dots, 2f, 1f)) { ProtectTexture = true };
        TextureBrush mine = selector.Current.Parameters.TryGet<TextureBrush>()!;
        BrushSettings preset = Textured(TexturePreset.Weave, 4f, 0.3f);

        BrushSettings next = selector.Select(preset);
        TextureBrush t = next.Parameters.TryGet<TextureBrush>()!;

        Assert.Same(mine.Pattern, t.Pattern);
        Assert.Equal(TexturePreset.Dots, t.Preset);
        Assert.Equal(2f, t.Scale);
        Assert.Equal(0.3f, t.Depth);
        Assert.Equal(TextureMode.Subtract, t.Mode);
        Assert.Same(next, selector.Current);

        TextureBrush original = preset.Parameters.TryGet<TextureBrush>()!;
        Assert.Equal(TexturePreset.Weave, original.Preset);   // the preset object is untouched
        Assert.Equal(4f, original.Scale);
    }

    [Fact]
    public void Protect_On_DoesNotAddATextureToABrushWithoutOne()
    {
        var selector = new BrushSelector(Textured(TexturePreset.Dots, 2f, 1f)) { ProtectTexture = true };
        BrushSettings next = selector.Select(Textured(TexturePreset.Weave, 4f, 0.3f, enabled: false));
        Assert.False(next.Parameters.TryGet<TextureBrush>()!.Enabled);

        BrushSettings bare = selector.Select(Brush());
        Assert.Null(bare.Parameters.TryGet<TextureBrush>());
    }
}

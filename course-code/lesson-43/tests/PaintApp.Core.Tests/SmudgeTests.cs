using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Smudge;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Presets;
using PaintApp.Rendering;

namespace PaintApp.Core.Tests;

public class SmudgeTests
{
    private static readonly Vector4 Red = new(1f, 0f, 0f, 1f);
    private static readonly Vector4 Blue = new(0f, 0f, 1f, 1f);

    // ---------- helpers ----------

    private static CpuLayerSurface TwoColors(int width, int height, int boundaryX, Vector4? left = null, Vector4? right = null)
    {
        var s = new CpuLayerSurface(width, height);
        s.Fill(new PixelRect(0, 0, boundaryX, height), left ?? Red);
        s.Fill(new PixelRect(boundaryX, 0, width - boundaryX, height), right ?? Blue);
        return s;
    }

    private static BrushSettings SmudgeBrushOf(float strength, bool finger = false, float diameter = 12f, float referenceSpacing = 0.1f)
    {
        var brush = new BrushSettings { Diameter = diameter, Hardness = 0.8f, Color = new Vector4(1f, 0f, 0f, 1f) };
        SmudgeBrush smudge = brush.Get<SmudgeBrush>();
        smudge.Enabled = true;
        smudge.Strength = strength;
        smudge.FingerPainting = finger;
        smudge.ReferenceSpacing = referenceSpacing;
        return brush;
    }

    /// <summary>Dabs on a horizontal or any straight line, one every <paramref name="step"/> pixels, including both ends.</summary>
    private static List<Dab> Line(Vector2 from, Vector2 to, float step, float diameter, float flow = 1f)
    {
        var dabs = new List<Dab>();
        float length = Vector2.Distance(from, to);
        int n = Math.Max(1, (int)MathF.Round(length / step));
        for (int i = 0; i <= n; i++) dabs.Add(new Dab(Vector2.Lerp(from, to, (float)i / n), diameter, flow));
        return dabs;
    }

    private static IHistoryCommand? Run(ILayerSurface surface, BrushSettings brush, IEnumerable<Dab> dabs, SurfaceRowOrder order = SurfaceRowOrder.TopFirst, bool quantize = false)
    {
        var engine = new SmudgeEngine(surface, brush, order, quantize);
        foreach (Dab d in dabs) engine.Apply(d);
        return engine.Finish();
    }

    private static byte[] All(ILayerSurface s) => s.ReadPixels(new PixelRect(0, 0, s.Width, s.Height));

    /// <summary>Wraps a top-first CPU surface and presents it bottom-first, like a GPU read-back.</summary>
    private sealed class BottomFirstSurface(CpuLayerSurface inner) : ILayerSurface
    {
        public int Width => inner.Width;
        public int Height => inner.Height;

        public byte[] ReadPixels(PixelRect rect) => PixelRows.FlipVertical(inner.ReadPixels(rect), rect.Width, rect.Height);

        public void WritePixels(PixelRect rect, byte[] rgba) => inner.WritePixels(rect, PixelRows.FlipVertical(rgba, rect.Width, rect.Height));
    }

    private static int ChangedBytes(byte[] a, byte[] b)
    {
        int n = 0;
        for (int i = 0; i < a.Length; i++) if (a[i] != b[i]) n++;
        return n;
    }

    // ---------- math ----------

    [Fact]
    public void StepFactor_IsDistanceOverDiameterTimesReferenceSpacing_AndClamped()
    {
        Assert.Equal(1f, SmudgeMath.StepFactor(1.2f, 12f, 0.1f), 5);
        Assert.Equal(0f, SmudgeMath.StepFactor(0f, 12f, 0.1f));
        Assert.Equal(0.5f, SmudgeMath.StepFactor(0.6f, 12f, 0.1f), 5);
        Assert.Equal(SmudgeMath.MaxStepFactor, SmudgeMath.StepFactor(1000f, 12f, 0.1f));
        Assert.Equal(0f, SmudgeMath.StepFactor(-5f, 12f, 0.1f)); // never negative
    }

    [Fact]
    public void DepositAndPickup_HaveTheDocumentedLimits()
    {
        Assert.Equal(0f, SmudgeMath.Deposit(1f, 0f, 1f));      // strength 0: nothing is put down
        Assert.Equal(1f, SmudgeMath.Deposit(1f, 1f, 1f));      // strength 1 under a fully covered pixel: replaced
        Assert.Equal(0f, SmudgeMath.Deposit(0.5f, 1f, 0f));    // finger did not move
        Assert.Equal(0f, SmudgeMath.Deposit(0f, 1f, 1f));      // outside the tip
        Assert.Equal(0.5f, SmudgeMath.Deposit(0.5f, 1f, 1f), 5);

        Assert.Equal(0f, SmudgeMath.Pickup(1f, 1f, 1f));       // strength 1: nothing new is picked up
        Assert.Equal(1f, SmudgeMath.Pickup(1f, 0f, 1f));       // strength 0: the finger is always clean
        Assert.Equal(0f, SmudgeMath.Pickup(0f, 0.3f, 1f));
        Assert.Equal(0.4f, SmudgeMath.Pickup(1f, 0.6f, 1f), 5);
    }

    [Theory]
    [InlineData(0.3f, 0.6f, 1f)]
    [InlineData(1f, 0.25f, 2f)]
    [InlineData(0.7f, 0.9f, 0.4f)]
    [InlineData(0.2f, 0.05f, 3.5f)]
    public void TwoHalfSteps_LeaveTheSameRemainderAsOneStep(float m, float s, float k)
    {
        // what is left of the old canvas: (1 - a); of the old carry: (1 - w/m)
        float oneStep = 1f - SmudgeMath.Deposit(m, s, k);
        float twoSteps = (1f - SmudgeMath.Deposit(m, s, k / 2f)) * (1f - SmudgeMath.Deposit(m, s, k / 2f));
        Assert.Equal(oneStep, twoSteps, 5);

        float carryOne = 1f - SmudgeMath.Pickup(1f, s, k);
        float carryTwo = (1f - SmudgeMath.Pickup(1f, s, k / 2f)) * (1f - SmudgeMath.Pickup(1f, s, k / 2f));
        Assert.Equal(carryOne, carryTwo, 5);
    }

    // ---------- engine ----------

    [Fact]
    public void Smudge_DragsTheColorForwardAndLeavesFarPixelsAlone()
    {
        CpuLayerSurface surface = TwoColors(64, 32, 32);
        byte[] before = All(surface);
        Run(surface, SmudgeBrushOf(0.8f), Line(new Vector2(20.5f, 16.5f), new Vector2(44.5f, 16.5f), 1.2f, 12f));

        Vector4 inside = surface.Pixel(38, 16);   // was pure blue, 6 px right of the boundary, on the path
        Assert.True(inside.X > 0.2f, $"red should have been dragged into the blue side, got {inside}");
        Assert.True(inside.Z < 0.8f);
        Assert.Equal(1f, inside.W, 2);             // opaque stays opaque: premultiplied mixing of two opaque colors

        Assert.Equal(Blue, surface.Pixel(38, 2));   // 14 px above the path: tip radius is 6
        Assert.Equal(Red, surface.Pixel(8, 16));    // behind the start: never touched
        Assert.Equal(Blue, surface.Pixel(60, 16));  // ahead of the end
        Assert.NotEqual(before, All(surface));
    }

    [Fact]
    public void HigherStrength_DragsTheColorFarther()
    {
        float Reach(float strength)
        {
            CpuLayerSurface s = TwoColors(80, 32, 32);
            Run(s, SmudgeBrushOf(strength), Line(new Vector2(24.5f, 16.5f), new Vector2(64.5f, 16.5f), 1.2f, 12f));
            return s.Pixel(60, 16).X; // far end of the stroke, 28 px past the boundary
        }

        float low = Reach(0.3f);
        float high = Reach(0.9f);
        Assert.True(high > low + 0.1f, $"strength 0.9 should carry red farther than 0.3 (got {high} vs {low})");
        Assert.True(Reach(1f) > 0.9f); // at 100% the first color is dragged on without fading (same pixel, same stroke)
    }

    [Fact]
    public void StrengthZero_ChangesNoPixel()
    {
        CpuLayerSurface surface = TwoColors(64, 32, 32);
        byte[] before = All(surface);
        IHistoryCommand? command = Run(surface, SmudgeBrushOf(0f), Line(new Vector2(20.5f, 16.5f), new Vector2(44.5f, 16.5f), 1.2f, 12f));
        Assert.Equal(before, All(surface));
        Assert.NotNull(command); // the rectangle was visited; Undo is a harmless no-op
    }

    [Fact]
    public void DabFlow_ScalesTheStrength()
    {
        CpuLayerSurface surface = TwoColors(64, 32, 32);
        byte[] before = All(surface);
        Run(surface, SmudgeBrushOf(1f), Line(new Vector2(20.5f, 16.5f), new Vector2(44.5f, 16.5f), 1.2f, 12f, flow: 0f));
        Assert.Equal(before, All(surface)); // pressure/flow 0 = a finger that does not touch the canvas
    }

    [Fact]
    public void FingerPainting_StartsTheStrokeWithTheBrushColor()
    {
        var white = new Vector4(1f, 1f, 1f, 1f);
        CpuLayerSurface plain = TwoColors(64, 32, 32, white, white);
        Run(plain, SmudgeBrushOf(0.7f, finger: false), Line(new Vector2(16.5f, 16.5f), new Vector2(40.5f, 16.5f), 1.2f, 12f));
        Assert.Equal(white, plain.Pixel(30, 16)); // smudging a flat color moves nothing

        CpuLayerSurface painted = TwoColors(64, 32, 32, white, white);
        Run(painted, SmudgeBrushOf(0.7f, finger: true), Line(new Vector2(16.5f, 16.5f), new Vector2(40.5f, 16.5f), 1.2f, 12f));
        Vector4 p = painted.Pixel(30, 16);
        Assert.True(p.X > 0.99f);
        Assert.True(p.Y < 0.6f, $"green should be reduced by the red finger paint, got {p}");
    }

    [Fact]
    public void Result_BarelyDependsOnTheSpacing()
    {
        Vector2 from = new(20.5f, 16.5f);
        Vector2 to = new(50.5f, 16.5f);
        Vector4 At(float step)
        {
            CpuLayerSurface s = TwoColors(80, 32, 32);
            Run(s, SmudgeBrushOf(0.8f), Line(from, to, step, 12f));
            return s.Pixel(40, 16);
        }

        Vector4 fine = At(0.6f);    // k = 0.5 per dab
        Vector4 reference = At(1.2f); // k = 1
        Vector4 coarse = At(2.4f);   // k = 2
        float spread = MathF.Max(MathF.Abs(fine.X - coarse.X), MathF.Abs(fine.X - reference.X));
        Assert.True(spread < 0.08f, $"red at the probe pixel: {fine.X:F3} / {reference.X:F3} / {coarse.X:F3}; spread {spread:F3}");
    }

    [Fact]
    public void EightBitRounding_KillsLightSmudges()
    {
        // a subtle blend between two close tones (skin retouching): per-dab changes are far below half a level
        var a = new Vector4(120f / 255f, 120f / 255f, 120f / 255f, 1f);
        var b = new Vector4(126f / 255f, 126f / 255f, 126f / 255f, 1f);
        BrushSettings brush = SmudgeBrushOf(0.15f);
        List<Dab> dabs = Line(new Vector2(20.5f, 16.5f), new Vector2(44.5f, 16.5f), 0.3f, 12f); // k = 0.25

        CpuLayerSurface naive = TwoColors(64, 32, 32, a, b);
        CpuLayerSurface floating = TwoColors(64, 32, 32, a, b);
        byte[] original = All(naive);
        Run(naive, brush, dabs, quantize: true);
        Run(floating, brush, dabs);

        Assert.Equal(0, ChangedBytes(original, All(naive)));                 // every deposit rounds back to the old level
        Assert.True(ChangedBytes(original, All(floating)) > 50, "the float tiles accumulate the small deposits"); // measured: 93 bytes
        Assert.True(floating.Pixel(33, 16).X < 125.5f / 255f);                  // next to the boundary the right tone really moved towards the left one (measured 124)
    }

    [Fact]
    public void Undo_RestoresEveryPixel_AndRedoRepeatsTheStroke()
    {
        CpuLayerSurface surface = TwoColors(96, 48, 40);
        byte[] original = All(surface);
        IHistoryCommand? command = Run(surface, SmudgeBrushOf(0.8f), Line(new Vector2(24.5f, 24.5f), new Vector2(70.5f, 30.5f), 1.2f, 14f));
        byte[] smudged = All(surface);

        Assert.NotNull(command);
        Assert.NotEqual(original, smudged);
        command!.Undo();
        Assert.Equal(original, All(surface));
        command.Redo();
        Assert.Equal(smudged, All(surface));
        Assert.True(command.SizeInBytes > 0);
    }

    [Fact]
    public void BottomFirstSurface_GivesTheSamePixelsAndTheSameUndo()
    {
        List<Dab> dabs = Line(new Vector2(20.5f, 10.5f), new Vector2(50.5f, 20.5f), 1.2f, 12f);
        BrushSettings brush = SmudgeBrushOf(0.8f);

        CpuLayerSurface top = TwoColors(64, 40, 32);
        Run(top, brush, dabs);

        CpuLayerSurface inner = TwoColors(64, 40, 32);
        var bottom = new BottomFirstSurface(inner);
        byte[] original = All(inner);
        IHistoryCommand? command = Run(bottom, brush, dabs, SurfaceRowOrder.BottomFirst);

        Assert.Equal(All(top), All(inner));
        command!.Undo();
        Assert.Equal(original, All(inner));
    }

    [Fact]
    public void ATileBoundaryInTheMiddleOfTheTip_DoesNotChangeTheResult()
    {
        // the same picture and stroke shifted by 64 px in x and y: tile edges fall at different places relative to the content
        CpuLayerSurface Make(int dx, int dy, out byte[] pixels)
        {
            CpuLayerSurface s = TwoColors(256, 256, 60 + dx);
            Run(s, SmudgeBrushOf(0.8f), Line(new Vector2(48.5f + dx, 60.5f + dy), new Vector2(72.5f + dx, 60.5f + dy), 1.2f, 12f));
            pixels = All(s);
            return s;
        }

        CpuLayerSurface a = Make(0, 0, out _);
        CpuLayerSurface b = Make(64, 64, out _);
        int worst = 0;
        for (int y = 50; y < 72; y++)
        {
            for (int x = 40; x < 82; x++)
            {
                Vector4 pa = a.Pixel(x, y);
                Vector4 pb = b.Pixel(x + 64, y + 64);
                worst = Math.Max(worst, (int)MathF.Round(MathF.Max(MathF.Max(MathF.Abs(pa.X - pb.X), MathF.Abs(pa.Y - pb.Y)), MathF.Max(MathF.Abs(pa.Z - pb.Z), MathF.Abs(pa.W - pb.W))) * 255f));
            }
        }

        Assert.True(worst <= 1, $"largest difference {worst} levels"); // the stroke crosses x = 64 and y = 64 (tile edges) in run A, x = 128 / y = 128 in run B
    }

    [Fact]
    public void DabsOutsideOrAtTheCanvasEdge_AreHarmless()
    {
        CpuLayerSurface surface = TwoColors(40, 40, 20);
        IHistoryCommand? command = Run(surface, SmudgeBrushOf(0.9f), Line(new Vector2(-30f, -30f), new Vector2(60f, 60f), 1.2f, 20f));
        Assert.NotNull(command);
        command!.Undo();
        Assert.Equal(All(TwoColors(40, 40, 20)), All(surface));

        CpuLayerSurface far = TwoColors(40, 40, 20);
        Assert.Null(Run(far, SmudgeBrushOf(0.9f), Line(new Vector2(-100f, -100f), new Vector2(-60f, -100f), 1.2f, 12f)));
    }

    [Fact]
    public void OneDab_OnlyPicksUp_AndFinishReturnsNull()
    {
        CpuLayerSurface surface = TwoColors(64, 32, 32);
        var engine = new SmudgeEngine(surface, SmudgeBrushOf(0.8f));
        Assert.True(engine.Apply(new Dab(new Vector2(30.5f, 16.5f), 12f)).IsEmpty);
        Assert.True(engine.Apply(new Dab(new Vector2(30.5f, 16.5f), 12f)).IsEmpty); // did not move: k = 0
        Assert.True(engine.Dirty.IsEmpty);
        Assert.Null(engine.Finish());
    }

    [Fact]
    public void SameInput_GivesTheSameBytes()
    {
        List<Dab> dabs = Line(new Vector2(20.5f, 16.5f), new Vector2(44.5f, 20.5f), 1.2f, 12f);
        CpuLayerSurface a = TwoColors(64, 32, 32);
        CpuLayerSurface b = TwoColors(64, 32, 32);
        Run(a, SmudgeBrushOf(0.7f), dabs);
        Run(b, SmudgeBrushOf(0.7f), dabs);
        Assert.Equal(All(a), All(b));
    }

    [Fact]
    public void TheEngineNeedsAnEnabledSmudgeGroup()
    {
        CpuLayerSurface surface = TwoColors(16, 16, 8);
        Assert.Throws<ArgumentException>(() => new SmudgeEngine(surface, new BrushSettings()));
        BrushSettings off = SmudgeBrushOf(0.5f);
        off.Get<SmudgeBrush>().Enabled = false;
        Assert.False(SmudgeBrush.IsActive(off));
        Assert.Throws<ArgumentException>(() => new SmudgeEngine(surface, off));
        Assert.True(SmudgeBrush.IsActive(SmudgeBrushOf(0.5f)));
    }

    [Fact]
    public void TheEngineKeepsItsOwnCopyOfTheSettings()
    {
        BrushSettings brush = SmudgeBrushOf(0f);
        CpuLayerSurface surface = TwoColors(64, 32, 32);
        byte[] before = All(surface);
        var engine = new SmudgeEngine(surface, brush);
        brush.Get<SmudgeBrush>().Strength = 1f; // the UI slider moves while the stroke runs: must not affect this stroke
        foreach (Dab d in Line(new Vector2(20.5f, 16.5f), new Vector2(44.5f, 16.5f), 1.2f, 12f)) engine.Apply(d);
        Assert.Equal(before, All(surface));
    }

    // ---------- presets and shader text ----------

    [Fact]
    public void TheNewParameter_IsSavedByThePresetCodecWithoutAnyChangeToIt()
    {
        BrushSettings brush = SmudgeBrushOf(0.35f, finger: true, referenceSpacing: 0.2f);
        Assert.NotNull(ParameterRegistry.Find(nameof(SmudgeBrush)));

        PresetLoadResult r = PresetJson.Read(PresetJson.Write(new BrushPreset("Wet finger", "Smudge", brush)));
        Assert.Empty(r.Warnings);
        SmudgeBrush back = r.Preset.Brush.Parameters.TryGet<SmudgeBrush>()!;
        Assert.True(back.Enabled);
        Assert.Equal(0.35f, back.Strength);
        Assert.True(back.FingerPainting);
        Assert.Equal(0.2f, back.ReferenceSpacing);
    }

    [Fact]
    public void GlslTwin_KeepsTheSameFormulas_TextCheckOnly()
    {
        // This does NOT run the shader. It only guards against editing one copy of the formula and forgetting the other.
        Assert.Contains("1.0 - pow(1.0 - c, k)", SmudgeGlsl.DepositFragment);
        Assert.Contains("m * (1.0 - pow(clamp(strength, 0.0, 1.0), k))", SmudgeGlsl.PickupFragment);
        Assert.Contains("mix(old, texelFetch(uCarry, o, 0), a)", SmudgeGlsl.DepositFragment);
        Assert.Contains("mix(carried, old, w)", SmudgeGlsl.PickupFragment);
        Assert.StartsWith("#version 330 core", SmudgeGlsl.DepositFragment);
        Assert.Contains("gl_VertexID", SmudgeGlsl.Vertex);
        Assert.Contains("1.5 / (uDab.z * min(1.0, uShape.x))", SmudgeGlsl.DepositFragment); // same edge width as TipMath.Coverage
    }
}

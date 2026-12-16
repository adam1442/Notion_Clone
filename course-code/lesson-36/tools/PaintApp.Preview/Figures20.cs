using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Smudge;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Preview;

/// <summary>Lesson 20 pictures: reference output of <see cref="SmudgeEngine"/> (CPU), not a screenshot of the app and not Photoshop.</summary>
public static class Figures20
{
    private const int W = 160;
    private const int H = 120;
    private const int Gap = 8;

    private static readonly Vector4[] Stripes =
    [
        new(0.90f, 0.20f, 0.20f, 1f), new(0.95f, 0.80f, 0.15f, 1f), new(0.20f, 0.65f, 0.30f, 1f), new(0.15f, 0.45f, 0.90f, 1f), new(0.55f, 0.25f, 0.70f, 1f),
    ];

    private static CpuLayerSurface StripedCanvas()
    {
        var s = new CpuLayerSurface(W, H);
        int w = W / Stripes.Length;
        for (int i = 0; i < Stripes.Length; i++) s.Fill(new PixelRect(i * w, 0, i == Stripes.Length - 1 ? W - i * w : w, H), Stripes[i]);
        return s;
    }

    private static BrushSettings Smudge(float strength, bool finger = false, float diameter = 22f)
    {
        var brush = new BrushSettings { Diameter = diameter, Hardness = 0.8f, Color = new Vector4(0.9f, 0.1f, 0.1f, 1f) };
        SmudgeBrush group = brush.Get<SmudgeBrush>();
        group.Enabled = true;
        group.Strength = strength;
        group.FingerPainting = finger;
        return brush;
    }

    private static IEnumerable<Dab> Path(Func<float, Vector2> at, float length, float diameter)
    {
        int n = Math.Max(1, (int)(length / (diameter * 0.05f)));
        for (int i = 0; i <= n; i++) yield return new Dab(at((float)i / n), diameter);
    }

    private static void Stroke(CpuLayerSurface s, BrushSettings brush)
    {
        var engine = new SmudgeEngine(s, brush);
        foreach (Dab d in Path(t => new Vector2(10f + 140f * t, 35f), 140f, brush.Diameter)) engine.Apply(d);
        engine.Finish();
        engine = new SmudgeEngine(s, brush);
        foreach (Dab d in Path(t => new Vector2(10f + 140f * t, 85f + 14f * MathF.Sin(t * MathF.PI * 3f)), 150f, brush.Diameter)) engine.Apply(d);
        engine.Finish();
    }

    private static byte[] Sheet(int panels, Func<int, byte[]> panel, int width = W, int height = H)
    {
        int total = panels * width + (panels - 1) * Gap;
        var rgba = new byte[total * height * 4];
        Array.Fill(rgba, (byte)255);
        for (int p = 0; p < panels; p++)
        {
            byte[] src = panel(p);
            for (int y = 0; y < height; y++) Buffer.BlockCopy(src, y * width * 4, rgba, (y * total + p * (width + Gap)) * 4, width * 4);
        }

        return rgba;
    }

    private static byte[] Pixels(CpuLayerSurface s) => s.ReadPixels(new PixelRect(0, 0, s.Width, s.Height)); // opaque: premultiplied == straight

    /// <summary>Light smudge between two close grays, contrast stretched x25 (levels 118..128 become 0..255) so the 6-level difference is visible.</summary>
    private static byte[] Stretch(CpuLayerSurface s)
    {
        byte[] p = Pixels(s);
        for (int i = 0; i < p.Length; i += 4)
        {
            byte v = (byte)Math.Clamp((p[i] - 118) * 25, 0, 255);
            p[i] = p[i + 1] = p[i + 2] = v;
        }

        return p;
    }

    public static IEnumerable<RawFigure> Raw
    {
        get
        {
            // 1) original, strength 0.9, strength 0.4, finger painting on a white canvas
            CpuLayerSurface hi = StripedCanvas();
            Stroke(hi, Smudge(0.9f));
            CpuLayerSurface lo = StripedCanvas();
            Stroke(lo, Smudge(0.4f));
            var white = new CpuLayerSurface(W, H);
            white.Fill(new PixelRect(0, 0, W, H), new Vector4(1f, 1f, 1f, 1f));
            Stroke(white, Smudge(0.7f, finger: true));
            CpuLayerSurface[] sheet = [StripedCanvas(), hi, lo, white];
            yield return new RawFigure("l20-smudge", 4 * W + 3 * Gap, H, Sheet(4, p => Pixels(sheet[p])));

            // 2) the same light stroke with RGBA8 rounding after every dab and with float tiles
            CpuLayerSurface Tones()
            {
                var s = new CpuLayerSurface(W, H);
                s.Fill(new PixelRect(0, 0, W / 2, H), new Vector4(120f / 255f, 120f / 255f, 120f / 255f, 1f));
                s.Fill(new PixelRect(W / 2, 0, W - W / 2, H), new Vector4(126f / 255f, 126f / 255f, 126f / 255f, 1f));
                return s;
            }

            CpuLayerSurface naive = Tones();
            CpuLayerSurface floating = Tones();
            BrushSettings light = Smudge(0.15f, diameter: 12f); // same numbers as the test EightBitRounding_KillsLightSmudges, k = 0.25
            foreach (var (surface, quantize) in new[] { (naive, true), (floating, false) })
            {
                var engine = new SmudgeEngine(surface, light, quantizeEachDab: quantize);
                for (int i = 0; i <= 160; i++) engine.Apply(new Dab(new Vector2(56.5f + 0.3f * i, 60.5f), 12f));
                engine.Finish();
            }

            CpuLayerSurface[] light3 = [Tones(), naive, floating];
            yield return new RawFigure("l20-light", 3 * W + 2 * Gap, H, Sheet(3, p => Stretch(light3[p])));
        }
    }
}

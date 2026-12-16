using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Geometry;
using PaintApp.Core.Gpu;
using PaintApp.Core.Transforms;

namespace PaintApp.Rendering.Diagnostics;

/// <summary>Lesson 40 checks: mirror copies by instancing vs the expanded dab list, and the free-transform shader vs the CPU resamplers.</summary>
public static partial class GpuChecks
{
    /// <summary>The shader interpolates in float and rounds once; the CPU does it in double and rounds once. Measured on llvmpipe: see the lesson.</summary>
    public const int ResampleTolerance = 1;

    static partial void AddTransformChecks(List<GpuCheck> checks)
    {
        checks.Add(new GpuCheck("mirror by instancing = expanded dabs (all 6 symmetry kinds)", "40", MirrorInstancing));
        checks.Add(new GpuCheck("free transform shader vs CPU: rotate + scale, bilinear", "40", () => ResampleAffine("free transform shader vs CPU: rotate + scale, bilinear", Affine2.Rotation(23, 32, 24).Then(Affine2.Scale(1.3, 1.3, 32, 24)).Then(Affine2.Translation(14, 10)), ResampleMode.Bilinear, ResampleTolerance)));
        checks.Add(new GpuCheck("free transform shader vs CPU: perspective, bilinear", "40", () => ResamplePerspective("free transform shader vs CPU: perspective, bilinear", new Mat3(1.0, 0.12, 6, 0.05, 1.0, 4, 0.0025, 0.0012, 1), ResampleTolerance)));
        checks.Add(new GpuCheck("free transform shader vs CPU: 90° turn, nearest (exact)", "40", () => ResampleAffine("free transform shader vs CPU: 90° turn, nearest (exact)", Affine2.Rotation(90, 32, 32).Then(Affine2.Translation(8, 8)), ResampleMode.Nearest, 0)));
    }

    private static GpuCheckResult MirrorInstancing()
    {
        const int size = 128;
        SymmetryKind[] kinds = [SymmetryKind.Vertical, SymmetryKind.Horizontal, SymmetryKind.Both, SymmetryKind.Radial, SymmetryKind.Line, SymmetryKind.Kaleidoscope];
        var rng = new Random(40);
        var dabs = new List<Dab>();
        for (int i = 0; i < 6; i++)
            dabs.Add(new Dab(new Vector2(rng.Next(70, 118), rng.Next(10, 118)), 14f + rng.Next(8), 0.9f, (float)(rng.NextDouble() * Math.PI), 0.5f, false, false, new Vector3(0.9f, 0.2f + 0.1f * i, 0.3f)));

        using var renderer = new BrushRenderer();
        using var instanced = new RenderTarget(size, size);
        using var expanded = new RenderTarget(size, size);
        int worst = 0;
        string detail = "";
        byte[]? picture = null;
        foreach (SymmetryKind kind in kinds)
        {
            var assist = new StrokeAssist { Symmetry = kind, Axis = new Vector2(64f, 64f), AxisAngleDegrees = 30f, RadialCount = 5 };
            var brush = new BrushSettings { Diameter = 16f, Hardness = 0.6f };

            IReadOnlyList<SymmetryCopy> copies = SymmetryCopies.Build(assist);
            instanced.Clear(0f, 0f, 0f, 0f);
            renderer.Draw(instanced, new DabBatch(brush, dabs), null, copies);

            var all = new List<Dab>(dabs);
            SymmetryMath.Expand(all, 0, assist);
            expanded.Clear(0f, 0f, 0f, 0f);
            renderer.Draw(expanded, new DabBatch(brush, all));

            byte[] a = GpuImage.Read(instanced), b = GpuImage.Read(expanded);
            ImageDiffResult diff = ImageDiff.Compare(b, a);
            worst = Math.Max(worst, diff.MaxDelta);
            detail += $"{kind}: {copies.Count} copies, max Δ {diff.MaxDelta}; ";
            if (kind == SymmetryKind.Kaleidoscope) picture = a;
        }

        return new GpuCheckResult("mirror by instancing = expanded dabs (all 6 symmetry kinds)", worst <= 1, detail.TrimEnd(' ', ';'), worst, picture, size, size);
    }

    private static GpuCheckResult ResampleAffine(string name, Affine2 forward, ResampleMode mode, int tolerance)
    {
        const int sw = 64, sh = 64, dw = 96, dh = 80;
        byte[] source = TestPattern.Noise(sw, sh, 31);
        byte[] cpu = Resampler.Resample(source, sw, sh, 4, forward, mode, new PixelRect(0, 0, dw, dh));   // the lesson-29 CPU resampler
        return Compare(name, source, sw, sh, cpu, Mat3.FromAffine(forward), mode, dw, dh, tolerance);
    }

    private static GpuCheckResult ResamplePerspective(string name, Mat3 forward, int tolerance)
    {
        const int sw = 64, sh = 48, dw = 96, dh = 80;
        byte[] source = TestPattern.Noise(sw, sh, 31);
        byte[] cpu = TransformReference.Resample(source, sw, sh, forward, bilinear: true, dw, dh);
        return Compare(name, source, sw, sh, cpu, forward, ResampleMode.Bilinear, dw, dh, tolerance);
    }

    private static GpuCheckResult Compare(string name, byte[] source, int sw, int sh, byte[] cpu, Mat3 forward, ResampleMode mode, int dw, int dh, int tolerance)
    {

        using var src = new RenderTarget(sw, sh);
        using var dst = new RenderTarget(dw, dh);
        using var renderer = new GpuTransformRenderer();
        GpuImage.Upload(src, source);
        renderer.Draw(src, dst, forward, mode);
        byte[] gpu = GpuImage.Read(dst);

        ImageDiffResult diff = ImageDiff.Compare(cpu, gpu, tolerance);
        return new GpuCheckResult(name, diff.Within(tolerance), $"{diff}; tolerance {tolerance}", diff.MaxDelta, gpu, dw, dh);
    }
}

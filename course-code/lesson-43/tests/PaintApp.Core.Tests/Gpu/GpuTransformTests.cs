using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Geometry;
using PaintApp.Core.Gpu;
using PaintApp.Rendering.Diagnostics;

namespace PaintApp.Core.Tests.Gpu;

/// <summary>Lesson 40: symmetry as data (proved equal to SymmetryMath.Expand), matrix packing for GLSL, and the GPU checks (skipped without a GL context).</summary>
public class GpuTransformTests
{
    private static List<Dab> RandomDabs(int seed, int count)
    {
        var rng = new Random(seed);
        var dabs = new List<Dab>();
        for (int i = 0; i < count; i++)
            dabs.Add(new Dab(new Vector2(rng.Next(0, 300), rng.Next(0, 300)), 5 + rng.Next(40), 1f, (float)(rng.NextDouble() * 6.2 - 3.1), 0.3f + 0.7f * (float)rng.NextDouble(), rng.Next(2) == 0, rng.Next(2) == 0));
        return dabs;
    }

    private static float AngleDifference(float a, float b)
    {
        float d = (a - b) % MathF.Tau;
        if (d > MathF.PI) d -= MathF.Tau;
        if (d < -MathF.PI) d += MathF.Tau;
        return MathF.Abs(d);
    }

    [Theory]
    [InlineData(SymmetryKind.None, 90f, 2)]
    [InlineData(SymmetryKind.Vertical, 90f, 2)]
    [InlineData(SymmetryKind.Horizontal, 90f, 2)]
    [InlineData(SymmetryKind.Both, 90f, 2)]
    [InlineData(SymmetryKind.Radial, 90f, 2)]
    [InlineData(SymmetryKind.Radial, 90f, 7)]
    [InlineData(SymmetryKind.Line, 0f, 2)]
    [InlineData(SymmetryKind.Line, 45f, 2)]
    [InlineData(SymmetryKind.Line, 123f, 2)]
    [InlineData(SymmetryKind.Kaleidoscope, 30f, 3)]
    [InlineData(SymmetryKind.Kaleidoscope, 77f, 8)]
    [InlineData(SymmetryKind.Kaleidoscope, 10f, 32)]
    public void Copies_EqualSymmetryMathExpand_PositionAngleAndFlips(SymmetryKind kind, float axisDegrees, int radial)
    {
        var assist = new StrokeAssist { Symmetry = kind, Axis = new Vector2(150.5f, 120.25f), AxisAngleDegrees = axisDegrees, RadialCount = radial };
        IReadOnlyList<SymmetryCopy> copies = SymmetryCopies.Build(assist);
        Assert.Equal(SymmetryMath.CopiesPerDab(assist), copies.Count);
        Assert.InRange(copies.Count, 1, SymmetryCopies.Max);

        List<Dab> originals = RandomDabs(1000 + (int)kind * 31 + radial, 25);
        var expanded = new List<Dab>(originals);
        SymmetryMath.Expand(expanded, 0, assist);
        Assert.Equal(originals.Count * copies.Count, expanded.Count);

        for (int d = 0; d < originals.Count; d++)
        {
            for (int k = 0; k < copies.Count; k++)
            {
                Dab want = expanded[d * copies.Count + k];       // dab-major order
                Dab got = copies[k].Apply(originals[d]);
                Assert.True(Vector2.Distance(want.Position, got.Position) < 2e-3f, $"{kind} dab {d} copy {k}: {want.Position} vs {got.Position}");
                Assert.True(AngleDifference(want.Angle, got.Angle) < 2e-4f, $"{kind} dab {d} copy {k}: angle {want.Angle} vs {got.Angle}");
                Assert.Equal((want.FlipX, want.FlipY), (got.FlipX, got.FlipY));
                Assert.Equal((want.Diameter, want.Roundness, want.Flow), (got.Diameter, got.Roundness, got.Flow));   // everything else is copied unchanged
            }
        }
    }

    [Fact]
    public void Copies_NoneIsOneIdentityCopy_AndMaximumFitsTheShaderArrays()
    {
        Assert.Single(SymmetryCopies.Build(new StrokeAssist()));
        var worst = new StrokeAssist { Symmetry = SymmetryKind.Kaleidoscope, RadialCount = 32 };
        Assert.Equal(SymmetryCopies.Max, SymmetryCopies.Build(worst).Count);
        Dab d = new(new Vector2(3, 4), 9f, 1f, 0.5f);
        Assert.Equal(d, SymmetryCopy.Identity.Apply(d));
    }

    [Fact]
    public void InverseMat3_AppliedWithTheShaderFormula_EqualsMat3Inverse()
    {
        var rng = new Random(3);
        for (int i = 0; i < 300; i++)
        {
            var h = new Mat3(0.5 + rng.NextDouble(), rng.NextDouble() * 0.4 - 0.2, rng.Next(-30, 30), rng.NextDouble() * 0.4 - 0.2, 0.5 + rng.NextDouble(), rng.Next(-30, 30), rng.NextDouble() * 0.002, rng.NextDouble() * 0.002, 1);
            Assert.True(h.TryInvert(out Mat3 back));
            float[] m = GpuTransformMath.InverseMat3(h);
            double x = rng.Next(0, 200) + 0.5, y = rng.Next(0, 200) + 0.5;
            bool expected = back.TryApply(x, y, out double eu, out double ev);
            bool actual = GpuTransformMath.Apply(m, (float)x, (float)y, out float au, out float av);
            Assert.Equal(expected, actual);
            if (expected) Assert.True(Math.Abs(eu - au) < 2e-3 && Math.Abs(ev - av) < 2e-3, $"({x},{y}): {eu},{ev} vs {au},{av}");
        }
    }

    [Fact]
    public void InverseMat3_IsColumnMajor_AndSingularIsRejected()
    {
        float[] m = GpuTransformMath.InverseMat3(Mat3.FromAffine(Affine2.Translation(10, 20)));
        Assert.Equal([1f, 0f, 0f, 0f, 1f, 0f, -10f, -20f, 1f], m);   // the translation sits in the THIRD COLUMN = elements 6 and 7
        Assert.Throws<ArgumentException>(() => GpuTransformMath.InverseMat3(new Mat3(0, 0, 0, 0, 0, 0, 0, 0, 1)));
    }

    [Fact]
    public void Mat3_InverseThenForward_IsIdentity_AndThenMeansFirstThisThenNext()
    {
        var m = new Mat3(1.1, 0.2, 5, -0.1, 0.9, 3, 0.001, 0.002, 1);
        Assert.True(m.TryInvert(out Mat3 inv));
        Mat3 id = m.Then(inv);
        Assert.True(Math.Abs(id.M00 - 1) < 1e-9 && Math.Abs(id.M11 - 1) < 1e-9 && Math.Abs(id.M22 - 1) < 1e-9 && Math.Abs(id.M01) < 1e-9 && Math.Abs(id.M20) < 1e-9);

        Mat3 first = Mat3.FromAffine(Affine2.Translation(10, 0)), second = Mat3.FromAffine(Affine2.Scale(2, 2));
        Assert.True(first.Then(second).TryApply(1, 1, out double x, out double y));
        Assert.Equal((22.0, 2.0), (x, y));   // (1,1) → (11,1) → (22,2)
    }

    [Fact]
    public void TransformReference_Affine_EqualsTheLesson29Resampler()
    {
        byte[] src = TestPattern.Noise(20, 16, 4);
        Affine2 a = Affine2.Rotation(31, 10, 8).Then(Affine2.Scale(1.2, 0.9)).Then(Affine2.Translation(3, 2));
        var dest = new PixelRect(0, 0, 30, 24);
        Assert.Equal(PaintApp.Core.Transforms.Resampler.Resample(src, 20, 16, 4, a, PaintApp.Core.Transforms.ResampleMode.Bilinear, dest),
            TransformReference.Resample(src, 20, 16, Mat3.FromAffine(a), true, 30, 24));
        Assert.Equal(PaintApp.Core.Transforms.Resampler.Resample(src, 20, 16, 4, a, PaintApp.Core.Transforms.ResampleMode.Nearest, dest),
            TransformReference.Resample(src, 20, 16, Mat3.FromAffine(a), false, 30, 24));
    }

    private static void AssertCheck(string fragment)
    {
        GpuCheckResult result = GpuHost.Run(() => GpuChecks.Execute(GpuChecks.All().Single(c => c.Lesson == "40" && c.Name.Contains(fragment))));
        Assert.True(result.Passed, result.ToString());
    }

    [GpuFact]
    public void Gpu_MirrorInstancing_EqualsExpandedDabs() => AssertCheck("mirror by instancing");

    [GpuFact]
    public void Gpu_RotateScale_EqualsCpuResampler() => AssertCheck("rotate + scale");

    [GpuFact]
    public void Gpu_Perspective_EqualsCpuProjectiveResampler() => AssertCheck("perspective");

    [GpuFact]
    public void Gpu_NinetyDegreeNearest_IsExact() => AssertCheck("90°");
}

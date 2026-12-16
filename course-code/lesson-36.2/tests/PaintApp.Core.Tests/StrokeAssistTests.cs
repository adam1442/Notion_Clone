using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Input;

namespace PaintApp.Core.Tests;

public class StrokeAssistTests
{
    private static BrushSettings Brush() => new() { Diameter = 20, Spacing = 0.25f, Hardness = 1f, PressureControlsSize = false };

    private static List<Dab> Run(StrokeAssist? assist, IEnumerable<Vector2> path, ulong seed = 1, BrushSettings? brush = null)
    {
        brush ??= Brush();
        var session = new StrokeSession { Assist = assist ?? new StrokeAssist() };
        var dabs = new List<Dab>();
        Vector2[] points = [.. path];
        session.Begin(new StrokePoint(points[0]), brush, dabs, seed);
        for (int i = 1; i < points.Length; i++) session.Extend(new StrokePoint(points[i]), brush, dabs);
        session.End(brush, dabs);
        return dabs;
    }

    private static IEnumerable<Vector2> Line(float step, float length = 400f)
    {
        for (float x = 0; x <= length; x += step) yield return new Vector2(50 + x, 60);
    }

    // ---- stabilizer ----

    [Fact]
    public void Stabilizer_LengthZero_IsTheIdentity()
    {
        var s = new PositionStabilizer();
        s.Reset(new StrokePoint(new Vector2(1, 2)));
        var p = new StrokePoint(new Vector2(30, -4), 0.4f, 0.2f, 1f);
        Assert.Equal(p, s.Next(p, 0f));
        Assert.Equal(0f, s.Lag);
    }

    [Fact]
    public void Stabilizer_StationaryPointer_NeverMovesTheBrush()
    {
        var s = new PositionStabilizer();
        s.Reset(new StrokePoint(new Vector2(10, 10)));
        s.Next(new StrokePoint(new Vector2(60, 10)), 40f);
        Vector2 before = s.Smoothed.Position;
        for (int i = 0; i < 20; i++) s.Next(new StrokePoint(new Vector2(60, 10)), 40f);
        Assert.Equal(before, s.Smoothed.Position);
    }

    [Theory]
    [InlineData(2f)]
    [InlineData(8f)]
    public void Stabilizer_SteadyStateLag_MatchesTheFormulaAndStaysBelowL(float step)
    {
        const float L = 40f;
        var s = new PositionStabilizer();
        s.Reset(new StrokePoint(Vector2.Zero));
        for (int i = 1; i <= 400; i++) s.Next(new StrokePoint(new Vector2(i * step, 0)), L);

        float expected = step / (MathF.Exp(step / L) - 1f);
        Assert.Equal(expected, s.Lag, 2);
        Assert.True(s.Lag < L);
    }

    [Fact]
    public void Stabilizer_LagBarelyDependsOnHowFinelyThePathIsSampled()
    {
        float Lag(float step)
        {
            var s = new PositionStabilizer();
            s.Reset(new StrokePoint(Vector2.Zero));
            for (int i = 1; i * step <= 800; i++) s.Next(new StrokePoint(new Vector2(i * step, 0)), 40f);
            return s.Lag;
        }

        Assert.InRange(Lag(2f) / Lag(8f), 0.9f, 1.15f);
    }

    [Fact]
    public void Stabilizer_PassesPressureTiltAndRotationThrough()
    {
        var s = new PositionStabilizer();
        s.Reset(new StrokePoint(Vector2.Zero));
        StrokePoint r = s.Next(new StrokePoint(new Vector2(20, 0), 0.3f, 0.6f, 2f), 30f);
        Assert.Equal((0.3f, 0.6f, 2f), (r.Pressure, r.Tilt, r.Rotation));
        Assert.True(r.Position.X > 0 && r.Position.X < 20);
    }

    // ---- session ----

    [Fact]
    public void Session_WithDefaultAssist_EqualsTheBareInterpolator()
    {
        Vector2[] path = [.. Line(4f, 200f)];
        var plain = new List<Dab>();
        var interpolator = new StrokeInterpolator();
        BrushSettings brush = Brush();
        interpolator.Begin(new StrokePoint(path[0]), brush, plain, 7);
        for (int i = 1; i < path.Length; i++) interpolator.Extend(new StrokePoint(path[i]), brush, plain);
        interpolator.End();

        Assert.Equal(plain, Run(null, path, 7));
    }

    [Fact]
    public void Session_Smoothing_ShortensTheStrokeUntilCatchUpFinishesIt()
    {
        Vector2[] path = [.. Line(4f, 300f)];
        var noCatch = new StrokeAssist { SmoothingLength = 60f, CatchUp = false };
        var catchUp = new StrokeAssist { SmoothingLength = 60f, CatchUp = true };

        float endWithout = Run(noCatch, path).Max(d => d.Position.X);
        float endWith = Run(catchUp, path).Max(d => d.Position.X);

        Assert.True(endWithout < 350f - 20f); // lags behind the pointer (end x = 350)
        Assert.True(endWith > 350f - 6f);     // reached the last raw point (within one dab spacing of 5 px)
    }

    [Fact]
    public void Session_Smoothing_ReducesJitterOfANoisyPath()
    {
        Vector2[] noisy = [.. Enumerable.Range(0, 100).Select(i => new Vector2(40 + i * 3f, 60 + (i % 2 == 0 ? 6f : -6f)))];
        float Roughness(List<Dab> d) => d.Zip(d.Skip(1), (a, b) => MathF.Abs(b.Position.Y - a.Position.Y)).Sum();

        float raw = Roughness(Run(null, noisy));
        float smooth = Roughness(Run(new StrokeAssist { SmoothingLength = 30f }, noisy));
        Assert.True(smooth < raw * 0.4f);
    }

    [Fact]
    public void Session_IsReproducibleWithTheSameSeed()
    {
        var assist = new StrokeAssist { SmoothingLength = 25f, Symmetry = SymmetryKind.Radial, Axis = new Vector2(200, 60), RadialCount = 3 };
        Vector2[] path = [.. Line(5f, 200f)];
        BrushSettings brush = Brush();
        brush.Get<PaintApp.Core.Brushes.Dynamics.ShapeDynamics>().Enabled = true;
        brush.Get<PaintApp.Core.Brushes.Dynamics.ShapeDynamics>().Size.Jitter = 0.5f;
        Assert.Equal(Run(assist, path, 3, brush), Run(assist, path, 3, brush));
        Assert.NotEqual(Run(assist, path, 3, brush), Run(assist, path, 4, brush));
    }

    // ---- symmetry ----

    private static readonly Vector2 Axis = new(200, 100);

    private static Dab Sample() => new(new Vector2(150, 70), 40f, 0.8f, Angle: 0.7f, Roundness: 0.6f, FlipX: false, FlipY: true, Opacity: 0.5f, TextureDepth: 0.3f, DualSeed: 0.25f);

    private static readonly TipMask Asymmetric = TipMask.FromFunction(16, (u, v) => 0.1f + 0.8f * u * (0.3f + 0.7f * v));

    private static float Cov(in Dab d, Vector2 pixel) => TipMath.Coverage(in d, TipKind.Image, 1f, Asymmetric, pixel);

    [Theory]
    [InlineData(SymmetryKind.None, 1)]
    [InlineData(SymmetryKind.Vertical, 2)]
    [InlineData(SymmetryKind.Horizontal, 2)]
    [InlineData(SymmetryKind.Both, 4)]
    [InlineData(SymmetryKind.Radial, 6)]
    public void Expand_AddsTheRightNumberOfCopies_DabMajor(SymmetryKind kind, int perDab)
    {
        var assist = new StrokeAssist { Symmetry = kind, Axis = Axis, RadialCount = 6 };
        Dab a = Sample(), b = Sample() with { Position = new Vector2(160, 75) };
        List<Dab> dabs = [new Dab(Vector2.Zero, 5f), a, b];
        SymmetryMath.Expand(dabs, 1, assist);

        Assert.Equal(1 + 2 * perDab, dabs.Count);
        Assert.Equal(new Dab(Vector2.Zero, 5f), dabs[0]);   // before `from`: untouched
        Assert.Equal(a, dabs[1]);
        Assert.Equal(b, dabs[1 + perDab]);                   // the second original follows the copies of the first
    }

    [Fact]
    public void Copies_KeepEverythingExceptPositionAngleAndFlip()
    {
        Dab d = Sample();
        foreach (Dab c in new[] { SymmetryMath.MirrorVertical(d, Axis), SymmetryMath.MirrorHorizontal(d, Axis), SymmetryMath.Rotate(d, Axis, 1f) })
            Assert.Equal((d.Diameter, d.Flow, d.Roundness, d.Opacity, d.TextureDepth, d.DualSeed), (c.Diameter, c.Flow, c.Roundness, c.Opacity, c.TextureDepth, c.DualSeed));
    }

    [Fact]
    public void MirrorVertical_ProducesTheMirrorImageOfTheTip()
    {
        Dab d = Sample();
        Dab m = SymmetryMath.MirrorVertical(d, Axis);
        Assert.Equal(250f, m.Position.X);
        for (float y = 45; y <= 95; y += 4)
            for (float x = 125; x <= 175; x += 4)
                Assert.Equal(Cov(d, new Vector2(x, y)), Cov(m, new Vector2(2 * Axis.X - x, y)), 4);
    }

    [Fact]
    public void MirrorHorizontal_ProducesTheMirrorImageOfTheTip()
    {
        Dab d = Sample();
        Dab m = SymmetryMath.MirrorHorizontal(d, Axis);
        for (float y = 45; y <= 95; y += 4)
            for (float x = 125; x <= 175; x += 4)
                Assert.Equal(Cov(d, new Vector2(x, y)), Cov(m, new Vector2(x, 2 * Axis.Y - y)), 4);
    }

    [Fact]
    public void Rotate_ProducesTheRotatedImageOfTheTip()
    {
        Dab d = Sample();
        const float phi = MathF.Tau / 5f;
        Dab r = SymmetryMath.Rotate(d, Axis, phi);
        float c = MathF.Cos(phi), s = MathF.Sin(phi);
        for (float y = 45; y <= 95; y += 4)
        {
            for (float x = 125; x <= 175; x += 4)
            {
                Vector2 q = new Vector2(x, y) - Axis;
                var rotated = Axis + new Vector2(c * q.X - s * q.Y, s * q.X + c * q.Y);
                Assert.Equal(Cov(d, new Vector2(x, y)), Cov(r, rotated), 4);
            }
        }
    }

    [Fact]
    public void Both_ContainsThePointReflection()
    {
        Dab d = Sample();
        Dab turned = SymmetryMath.Rotate(d, Axis, MathF.PI);
        Dab viaMirrors = SymmetryMath.MirrorHorizontal(SymmetryMath.MirrorVertical(d, Axis), Axis);
        Assert.Equal(turned.Position.X, viaMirrors.Position.X, 3);
        Assert.Equal(turned.Position.Y, viaMirrors.Position.Y, 3);
        for (float x = 130; x <= 170; x += 8)
            Assert.Equal(Cov(turned, new Vector2(2 * Axis.X - x, 2 * Axis.Y - 70)), Cov(viaMirrors, new Vector2(2 * Axis.X - x, 2 * Axis.Y - 70)), 4);
    }

    [Fact]
    public void Radial_CopiesLieOnACircleWithEqualAngularSteps()
    {
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Radial, Axis = Axis, RadialCount = 5 };
        List<Dab> dabs = [Sample()];
        SymmetryMath.Expand(dabs, 0, assist);

        float radius = (dabs[0].Position - Axis).Length();
        Assert.All(dabs, d => Assert.Equal(radius, (d.Position - Axis).Length(), 2));
        for (int k = 1; k < 5; k++)
        {
            Vector2 a = dabs[0].Position - Axis, b = dabs[k].Position - Axis;
            float angle = MathF.Atan2(a.X * b.Y - a.Y * b.X, Vector2.Dot(a, b)); // signed, clockwise on screen
            float expected = MathF.IEEERemainder(MathF.Tau * k / 5f, MathF.Tau);
            Assert.Equal(expected, angle, 3);
        }
    }

    [Fact]
    public void RadialCount_IsClamped() => Assert.Equal((2, 32), (new StrokeAssist { RadialCount = 0 }.RadialCount, new StrokeAssist { RadialCount = 99 }.RadialCount));

    [Fact]
    public void Session_VerticalSymmetry_PaintsAMirroredStroke()
    {
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Vertical, Axis = new Vector2(300, 60) };
        List<Dab> dabs = Run(assist, Line(4f, 200f));
        Assert.Equal(0, dabs.Count % 2);
        for (int i = 0; i < dabs.Count; i += 2)
            Assert.Equal(600f - dabs[i].Position.X, dabs[i + 1].Position.X, 3);
    }
}

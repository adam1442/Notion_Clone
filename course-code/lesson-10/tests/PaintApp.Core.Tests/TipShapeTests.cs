using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Input;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class TipShapeTests
{
    private static readonly Vector2 Center = new(200, 200);

    // diameter 100 -> radius 50
    private static Dab D(float angle = 0f, float roundness = 1f) => new(Center, 100f, 1f, angle, roundness);

    private static float Cov(Dab d, float dx, float dy, TipKind kind = TipKind.Round, float hardness = 1f, TipMask? image = null) =>
        TipMath.Coverage(in d, kind, hardness, image, Center + new Vector2(dx, dy));

    [Fact]
    public void HardRoundTip_IsSolidInsideAndEmptyOutside()
    {
        Assert.Equal(1f, Cov(D(), 0, 0), 1e-4f);
        Assert.Equal(1f, Cov(D(), 25, 0), 1e-4f);
        Assert.Equal(0f, Cov(D(), 60, 0), 1e-4f);
    }

    [Fact]
    public void SoftRoundTip_FallsOffSmoothly()
    {
        Assert.Equal(1f, Cov(D(), 0, 0, hardness: 0f), 1e-4f);
        Assert.Equal(0.5f, Cov(D(), 25, 0, hardness: 0f), 1e-3f);   // smoothstep(0.5)
        Assert.True(Cov(D(), 40, 0, hardness: 0f) < Cov(D(), 25, 0, hardness: 0f));
    }

    [Fact]
    public void Roundness_ShrinksTheMinorAxis()
    {
        Dab flat = D(roundness: 0.5f);              // minor radius 25
        Assert.Equal(1f, Cov(flat, 30, 0), 1e-4f);  // along the major axis
        Assert.Equal(0f, Cov(flat, 0, 30), 1e-4f);  // beyond the minor radius
    }

    [Fact]
    public void Angle_RotatesClockwiseOnScreen()
    {
        Dab turned = D(angle: MathF.PI / 2f, roundness: 0.5f); // major axis now points down (+y)
        Assert.Equal(1f, Cov(turned, 0, 40), 1e-4f);
        Assert.Equal(0f, Cov(turned, 40, 0), 1e-4f);
    }

    [Fact]
    public void SquareTip_CoversTheCornerARoundTipMisses()
    {
        Assert.Equal(1f, Cov(D(), 45, 45, TipKind.Square), 1e-4f);
        Assert.Equal(0f, Cov(D(), 45, 45, TipKind.Round), 1e-4f);
    }

    [Fact]
    public void ImageTip_FlipXMirrorsTheMask()
    {
        TipMask left = TipMask.FromFunction(16, (x, _) => x < 0f ? 1f : 0f);
        Assert.Equal(1f, Cov(D(), -25, 0, TipKind.Image, image: left), 1e-3f);
        Assert.Equal(0f, Cov(D(), 25, 0, TipKind.Image, image: left), 1e-3f);

        Dab flipped = D() with { FlipX = true };
        Assert.Equal(0f, Cov(flipped, -25, 0, TipKind.Image, image: left), 1e-3f);
        Assert.Equal(1f, Cov(flipped, 25, 0, TipKind.Image, image: left), 1e-3f);
    }

    [Fact]
    public void ImageTip_RowZeroIsTheTop_AndAngleTurnsIt()
    {
        TipMask top = TipMask.FromFunction(16, (_, y) => y < 0f ? 1f : 0f);
        Assert.Equal(1f, Cov(D(), 0, -25, TipKind.Image, image: top), 1e-3f);
        Assert.Equal(0f, Cov(D(), 0, 25, TipKind.Image, image: top), 1e-3f);

        Dab upsideDown = D(angle: MathF.PI);
        Assert.Equal(1f, Cov(upsideDown, 0, 25, TipKind.Image, image: top), 1e-3f);
    }

    [Fact]
    public void ImageTip_WithoutMask_IsEmpty() => Assert.Equal(0f, Cov(D(), 0, 0, TipKind.Image));

    [Fact]
    public void Raster_AreaScalesWithRoundness_AndNotWithAngle()
    {
        static float Area(float angle, float roundness)
        {
            var brush = new BrushSettings { Hardness = 1f };
            var raster = new CpuStrokeRaster(100, 100);
            raster.Draw(brush, [new Dab(new Vector2(50, 50), 60f, 1f, angle, roundness)]);
            return raster.TotalAlpha();
        }

        float round = Area(0f, 1f);
        Assert.InRange(round, 0.88f * MathF.PI * 30 * 30, 1.02f * MathF.PI * 30 * 30); // edge ramp sits inside the radius
        Assert.InRange(Area(0f, 0.5f) / round, 0.45f, 0.55f);
        Assert.Equal(Area(0f, 0.5f), Area(0.7f, 0.5f), Area(0f, 0.5f) * 0.02f);
    }

    [Fact]
    public void TipShape_WritesBaseValues_AndMultipliesRoundness()
    {
        var tip = new TipShape { AngleDegrees = 90f, Roundness = 0.5f, FlipX = true };
        var draft = new DabDraft(Vector2.Zero, 10f, 1f) { Roundness = 0.8f };
        var context = new DabContext(new StrokePoint(Vector2.Zero), 0f, 0f, 0, new DabRandom(1));

        tip.Apply(ref draft, in context);

        Assert.Equal(MathF.PI / 2f, draft.Angle, 1e-5f);
        Assert.Equal(0.4f, draft.Roundness, 1e-5f);
        Assert.True(draft.FlipX);
        Assert.False(draft.FlipY);
    }

    [Fact]
    public void Interpolator_PutsTheTipOnEveryDab_AndSpacingIgnoresRoundness()
    {
        var brush = new BrushSettings { Diameter = 20f, Spacing = 0.1f };
        TipShape tip = brush.Get<TipShape>();
        tip.Roundness = 0.4f;
        tip.AngleDegrees = 30f;

        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(Vector2.Zero, brush, dabs, 1);
        stroke.Extend(new Vector2(10, 0), brush, dabs);

        Assert.Equal(6, dabs.Count); // 0,2,...,10: same as a round brush
        Assert.All(dabs, d =>
        {
            Assert.Equal(0.4f, d.Roundness, 1e-5f);
            Assert.Equal(30f * TipShape.DegreesToRadians, d.Angle, 1e-5f);
        });
    }

    [Fact]
    public void TipMask_ValidatesItsData_AndSamplesBilinearly()
    {
        Assert.Throws<ArgumentException>(() => new TipMask(2, 2, new byte[3]));

        var gradient = new TipMask(2, 1, new byte[] { 0, 255 });
        Assert.Equal(0.5f, gradient.Sample(0.5f, 0.5f), 1e-4f); // halfway between the two texel centers
        Assert.Equal(1f, gradient.Sample(1f, 0.5f), 1e-4f);     // clamped at the edge
    }

    // ---- interpolation ----

    private static List<Dab> Run(BrushSettings brush, params Vector2[] path)
    {
        var dabs = new List<Dab>();
        var stroke = new StrokeInterpolator();
        stroke.Begin(path[0], brush, dabs, 1);
        for (int i = 1; i < path.Length; i++) stroke.Extend(path[i], brush, dabs);
        return dabs;
    }

    private static (BrushSettings Linear, BrushSettings Smooth) Pair()
    {
        var linear = new BrushSettings { Diameter = 20f, Spacing = 0.1f };
        BrushSettings smooth = linear.Clone();
        smooth.Get<TipShape>().Interpolation = PathInterpolation.Smooth;
        return (linear, smooth);
    }

    [Fact]
    public void SmoothPath_OnAStraightLine_EqualsLinear()
    {
        var (linear, smooth) = Pair();
        List<Dab> a = Run(linear, Vector2.Zero, new Vector2(31, 0));
        List<Dab> b = Run(smooth, Vector2.Zero, new Vector2(31, 0));

        Assert.Equal(a.Count, b.Count);
        for (int i = 0; i < a.Count; i++)
        {
            Assert.Equal(a[i].Position.X, b[i].Position.X, 1e-3f);
            Assert.Equal(a[i].Position.Y, b[i].Position.Y, 1e-3f);
        }
    }

    [Fact]
    public void SmoothPath_RoundsACorner_LinearStaysOnThePolyline()
    {
        var (linear, smooth) = Pair();
        List<Dab> a = Run(linear, Vector2.Zero, new Vector2(10, 0), new Vector2(10, 10));
        List<Dab> b = Run(smooth, Vector2.Zero, new Vector2(10, 0), new Vector2(10, 10));

        Assert.All(a, d => Assert.True(d.Position.X <= 10.001f));
        Assert.Contains(b, d => d.Position.X > 10.5f); // the curve bulges past the corner (max ~ +1.48 px)
    }

    [Fact]
    public void Hermite_PassesThroughItsEndpoints()
    {
        var p1 = new Vector2(3, 4);
        var p2 = new Vector2(13, 9);
        Assert.Equal(p1, PathSmoothing.Hermite(p1, new Vector2(5, 0), p2, new Vector2(0, 5), 0f));
        Assert.Equal(p2, PathSmoothing.Hermite(p1, new Vector2(5, 0), p2, new Vector2(0, 5), 1f));
    }
}

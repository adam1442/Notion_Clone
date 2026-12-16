using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 30: mirror painting at any angle, kaleidoscope, guides and the axis editor.</summary>
public class MirrorTests
{
    // an image tip that is symmetric under NO reflection: a plain gradient whose direction is not along an axis
    private static readonly TipMask Skewed = TipMask.FromFunction(32, (u, v) => 0.5f + 0.35f * u + 0.1f * v);

    private static float Coverage(in Dab d, Vector2 q) => TipMath.Coverage(in d, TipKind.Image, 0.8f, Skewed, q);

    private static Dab RandomDab(Random r) => new(
        new Vector2(r.Next(40, 160), r.Next(40, 160)),
        Diameter: 30 + r.Next(30),
        Angle: (float)(r.NextDouble() * Math.Tau),
        Roundness: 0.35f + (float)r.NextDouble() * 0.65f,
        FlipX: r.Next(2) == 0,
        FlipY: r.Next(2) == 0);

    [Fact]
    public void MirrorLine_AtAnyAngle_GivesTheSameCoverageAtTheReflectedPoint()
    {
        var random = new Random(21);
        int checkedPoints = 0, visible = 0;
        for (int i = 0; i < 80; i++)
        {
            Dab d = RandomDab(random);
            var center = new Vector2(random.Next(50, 150), random.Next(50, 150));
            float theta = (float)(random.NextDouble() * Math.PI);
            Dab m = SymmetryMath.MirrorLine(d, center, theta);

            for (int k = 0; k < 40; k++)
            {
                var q = d.Position + new Vector2((float)(random.NextDouble() - 0.5) * d.Diameter, (float)(random.NextDouble() - 0.5) * d.Diameter);
                float a = Coverage(d, q);
                float b = Coverage(m, SymmetryMath.Reflect(q, center, theta));
                Assert.True(MathF.Abs(a - b) < 2e-3f, $"dab {i}, θ={theta}: {a} vs {b}");
                checkedPoints++;
                if (a > 0.05f) visible++;
            }
        }

        Assert.True(visible > checkedPoints / 4, "the test must actually look at painted pixels");
    }

    [Fact]
    public void Control_WithoutTheFlipOrWithTheOldAngleRule_TheCoverageDiffers()
    {
        // proves the test above has teeth: a "mirror" that only moves the position is NOT a mirror image
        var random = new Random(5);
        int different = 0;
        for (int i = 0; i < 40; i++)
        {
            Dab d = RandomDab(random);
            float theta = (float)(random.NextDouble() * Math.PI);
            Dab naive = d with { Position = SymmetryMath.Reflect(d.Position, Vector2.Zero, theta) };
            var q = d.Position + new Vector2(6f, -4f);
            if (MathF.Abs(Coverage(d, q) - Coverage(naive, SymmetryMath.Reflect(q, Vector2.Zero, theta))) > 0.05f) different++;
        }

        Assert.True(different > 20);
    }

    [Fact]
    public void MirrorLine_AtNinetyDegrees_IsTheOldVerticalMirror_AndTwiceIsTheIdentity()
    {
        var axis = new Vector2(100, 80);
        var d = new Dab(new Vector2(130, 60), 40, Angle: 0.7f, Roundness: 0.5f, FlipY: true);
        Dab a = SymmetryMath.MirrorLine(d, axis, MathF.PI / 2f);
        Dab b = SymmetryMath.MirrorVertical(d, axis);
        Assert.Equal(b.Position.X, a.Position.X, 3);
        Assert.Equal(b.Position.Y, a.Position.Y, 3);
        Assert.Equal(b.Angle, a.Angle, 4);
        Assert.Equal(b.FlipX, a.FlipX);

        Dab back = SymmetryMath.MirrorLine(SymmetryMath.MirrorLine(d, axis, 0.4f), axis, 0.4f);
        Assert.Equal(d.Position.X, back.Position.X, 3);
        Assert.Equal(d.Position.Y, back.Position.Y, 3);
        Assert.False(back.FlipX);                                           // flipped twice
        Assert.Equal(0.0, Math.IEEERemainder(back.Angle - d.Angle, Math.Tau), 4);
    }

    [Theory]
    [InlineData(SymmetryKind.Line, 2)]
    [InlineData(SymmetryKind.Kaleidoscope, 10)]
    public void Expand_CopiesPerDab(SymmetryKind kind, int perDab)
    {
        var assist = new StrokeAssist { Symmetry = kind, Axis = new Vector2(100, 100), RadialCount = 5, AxisAngleDegrees = 30 };
        Assert.Equal(perDab, SymmetryMath.CopiesPerDab(assist));
        var dabs = new List<Dab> { new(new Vector2(10, 10), 5f), new(new Vector2(130, 70), 12f) };
        SymmetryMath.Expand(dabs, 1, assist);
        Assert.Equal(1 + perDab, dabs.Count);
        Assert.Equal(new Vector2(10, 10), dabs[0].Position);        // before `from` is untouched
        Assert.Equal(new Vector2(130, 70), dabs[1].Position);       // the original comes first (dab-major)
    }

    [Fact]
    public void Kaleidoscope_PositionsAreInvariantUnderTheMirrorAndUnderTheRotation()
    {
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Kaleidoscope, Axis = new Vector2(100, 100), RadialCount = 6, AxisAngleDegrees = 20 };
        var dabs = new List<Dab> { new(new Vector2(150, 90), 10f) };
        SymmetryMath.Expand(dabs, 0, assist);
        Assert.Equal(12, dabs.Count);

        float theta = 20f * MathF.PI / 180f;
        bool Has(Vector2 p) => dabs.Any(d => Vector2.Distance(d.Position, p) < 1e-2f);
        foreach (Dab d in dabs.ToArray())
        {
            Assert.True(Has(SymmetryMath.Reflect(d.Position, assist.Axis, theta)));
            Assert.True(Has(SymmetryMath.Rotate(d, assist.Axis, MathF.Tau / 6f).Position));
        }
    }

    // ───────────── a whole stroke on a canvas ─────────────

    private static CpuLayerSurface Paint(StrokeAssist assist)
    {
        var surface = new CpuLayerSurface(100, 100);
        var layer = new Layer(Guid.NewGuid(), "L", surface);
        var runner = new CpuStrokeRunner();
        runner.Assist.Symmetry = assist.Symmetry;
        runner.Assist.Axis = assist.Axis;
        runner.Assist.AxisAngleDegrees = assist.AxisAngleDegrees;
        runner.Assist.RadialCount = assist.RadialCount;
        var brush = new BrushSettings { Diameter = 9f, Hardness = 0.7f, Color = new Vector4(1, 0, 0, 1) };
        runner.Begin(layer, brush, new StrokePoint(new Vector2(62, 18), 1f), null, seed: 3);
        runner.Extend([new StrokePoint(new Vector2(70, 34), 1f), new StrokePoint(new Vector2(88, 40), 1f), new StrokePoint(new Vector2(80, 57), 1f)]);
        runner.End();
        return surface;
    }

    private static float PaintedArea(CpuLayerSurface s)
    {
        float sum = 0;
        for (int y = 0; y < 100; y++)
            for (int x = 0; x < 100; x++) sum += s.Pixel(x, y).W;
        return sum;
    }

    [Fact]
    public void Stroke_AcrossTheDiagonal_IsMirroredIntoTheTranspose()
    {
        CpuLayerSurface s = Paint(new StrokeAssist { Symmetry = SymmetryKind.Line, Axis = new Vector2(50, 50), AxisAngleDegrees = 45 });
        Assert.True(PaintedArea(s) > 200f);
        for (int y = 0; y < 100; y++)
            for (int x = 0; x < 100; x++)
                Assert.True(MathF.Abs(s.Pixel(x, y).W - s.Pixel(y, x).W) < 0.01f, $"({x},{y})");
        Assert.True(s.Pixel(70, 34).W > 0.5f && s.Pixel(34, 70).W > 0.5f);
    }

    [Fact]
    public void Stroke_Kaleidoscope4At45Degrees_IsInvariantUnderTransposeAndQuarterTurn()
    {
        CpuLayerSurface s = Paint(new StrokeAssist { Symmetry = SymmetryKind.Kaleidoscope, Axis = new Vector2(50, 50), AxisAngleDegrees = 45, RadialCount = 4 });
        float single = PaintedArea(Paint(new StrokeAssist { Symmetry = SymmetryKind.None }));
        Assert.True(PaintedArea(s) > 4f * single * 0.9f);   // eight copies, partly overlapping
        for (int y = 0; y < 100; y++)
        {
            for (int x = 0; x < 100; x++)
            {
                float a = s.Pixel(x, y).W;
                Assert.True(MathF.Abs(a - s.Pixel(y, x).W) < 0.01f, $"transpose ({x},{y})");
                Assert.True(MathF.Abs(a - s.Pixel(99 - y, x).W) < 0.01f, $"quarter turn ({x},{y})");
            }
        }
    }

    // ───────────── guides ─────────────

    private static readonly PixelRect View = new(0, 0, 100, 80);

    [Fact]
    public void Guides_VerticalLine_IsClippedToTheView()
    {
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Vertical, Axis = new Vector2(50, 40) };
        GuideSegment g = Assert.Single(SymmetryGuides.Lines(assist, View));
        Assert.Equal(new Vector2(50, 0), g.A);
        Assert.Equal(new Vector2(50, 80), g.B);
    }

    [Fact]
    public void Guides_Diagonal_RunsFromBorderToBorder()
    {
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Line, Axis = new Vector2(50, 40), AxisAngleDegrees = 45 };
        GuideSegment g = Assert.Single(SymmetryGuides.Lines(assist, View));
        Vector2 lo = g.A.X < g.B.X ? g.A : g.B, hi = g.A.X < g.B.X ? g.B : g.A;
        Assert.True(Vector2.Distance(lo, new Vector2(10, 0)) < 1e-3f);
        Assert.True(Vector2.Distance(hi, new Vector2(90, 80)) < 1e-3f);
    }

    [Fact]
    public void Guides_LineOutsideTheView_ProducesNothing()
    {
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Vertical, Axis = new Vector2(500, 40) };
        Assert.Empty(SymmetryGuides.Lines(assist, View));
    }

    [Fact]
    public void Guides_Counts_PerKind()
    {
        var c = new Vector2(50, 40);
        Assert.Empty(SymmetryGuides.Lines(new StrokeAssist(), View));
        Assert.Equal(2, SymmetryGuides.Lines(new StrokeAssist { Symmetry = SymmetryKind.Both, Axis = c }, View).Count);
        Assert.Equal(6, SymmetryGuides.Lines(new StrokeAssist { Symmetry = SymmetryKind.Radial, Axis = c, RadialCount = 6 }, View).Count);
        Assert.Equal(3, SymmetryGuides.Lines(new StrokeAssist { Symmetry = SymmetryKind.Kaleidoscope, Axis = c, RadialCount = 3 }, View).Count);
    }

    [Fact]
    public void Guides_RadialSpokes_StartAtTheCenter()
    {
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Radial, Axis = new Vector2(50, 40), RadialCount = 4 };
        foreach (GuideSegment g in SymmetryGuides.Lines(assist, View)) Assert.True(Vector2.Distance(g.A, assist.Axis) < 1e-3f);
    }

    // ───────────── axis editor ─────────────

    [Fact]
    public void AxisEditor_DragsTheCenter_AndCancelPutsItBack()
    {
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Vertical, Axis = new Vector2(100, 100) };
        var editor = new SymmetryAxisEditor(assist);
        Assert.True(editor.Begin(new Vector2(103, 98), 1f));
        editor.Drag(new Vector2(143, 128), shift: false);
        Assert.Equal(new Vector2(140, 130), assist.Axis);
        editor.Cancel();
        Assert.Equal(new Vector2(100, 100), assist.Axis);
        Assert.False(editor.IsDragging);
    }

    [Fact]
    public void AxisEditor_RotatesTheLine_ShiftSnapsToFifteen_AndTheAngleIsFolded()
    {
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Line, Axis = new Vector2(100, 100), AxisAngleDegrees = 90 };
        var editor = new SymmetryAxisEditor(assist);
        Vector2 knob = editor.RotateKnob(1f);
        Assert.Equal(AxisHandle.Rotate, editor.HitTest(knob, 1f));
        Assert.True(editor.Begin(knob, 1f));

        double r = 37 * Math.PI / 180;
        editor.Drag(new Vector2(100 + 50 * (float)Math.Cos(r), 100 + 50 * (float)Math.Sin(r)), shift: true);
        Assert.Equal(30f, assist.AxisAngleDegrees, 3);
        editor.Drag(new Vector2(50, 100), shift: false);              // pointing left = 180° = the horizontal line = 0°
        Assert.Equal(0f, assist.AxisAngleDegrees, 3);
        editor.Cancel();
        Assert.Equal(90f, assist.AxisAngleDegrees, 3);
    }

    [Fact]
    public void AxisEditor_HandleSizeIsConstantOnScreen_AndNothingToGrabWithoutSymmetry()
    {
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Radial, Axis = new Vector2(100, 100) };
        var editor = new SymmetryAxisEditor(assist);
        Assert.Equal(AxisHandle.Center, editor.HitTest(new Vector2(104, 100), 1f));
        Assert.Equal(AxisHandle.None, editor.HitTest(new Vector2(104, 100), 4f));       // 16 screen px away at zoom 4
        Assert.Equal(AxisHandle.None, editor.HitTest(editor.RotateKnob(1f), 1f));       // radial has no line angle
        assist.Symmetry = SymmetryKind.None;
        Assert.Equal(AxisHandle.None, editor.HitTest(new Vector2(100, 100), 1f));
    }

    [Fact]
    public void AxisAngle_IsFoldedIntoHalfATurn()
    {
        var a = new StrokeAssist { AxisAngleDegrees = 225 };
        Assert.Equal(45f, a.AxisAngleDegrees, 3);
        a.AxisAngleDegrees = -30;
        Assert.Equal(150f, a.AxisAngleDegrees, 3);
    }
}

using System.Numerics;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;
using PaintApp.Core.Vector;

namespace PaintApp.Core.Tests;

public class VectorTests
{
    private static readonly VectorColor Black = new(0, 0, 0);

    private static double Area(SelectionMask? mask)
    {
        Assert.NotNull(mask);
        long sum = 0;
        foreach (byte b in mask.Coverage) sum += b;
        return sum / 255.0;
    }

    private static VectorStyle FillOnly(FillRule rule = FillRule.NonZero) => new() { Fill = Black, FillRule = rule };

    private static VectorStyle StrokeOnly(float width, LineCap cap = LineCap.Butt, LineJoin join = LineJoin.Miter, float limit = 4f) =>
        new() { Fill = null, Stroke = Black, StrokeWidth = width, Cap = cap, Join = join, MiterLimit = limit };

    private static SelectionMask Fill(VectorPath path, int size = 100, FillRule rule = FillRule.NonZero) =>
        VectorRenderer.Rasterize(VectorObject.Create("t", path, FillOnly(rule)), size, size).Fill!;

    private static SelectionMask Stroke(VectorPath path, VectorStyle style, int width = 100, int height = 100) =>
        VectorRenderer.Rasterize(VectorObject.Create("t", path, style), width, height).Stroke!;

    private static VectorPath Poly(params (float X, float Y)[] points)
    {
        var b = new PathBuilder().MoveTo(points[0].X, points[0].Y);
        for (int i = 1; i < points.Length; i++) b.LineTo(points[i].X, points[i].Y);
        return b.Build();
    }

    private static VectorPath Pentagram()
    {
        var b = new PathBuilder();
        for (int i = 0; i < 5; i++)
        {
            float a = (-90f + 144f * i) * MathF.PI / 180f;
            float x = 50f + 40f * MathF.Cos(a), y = 50f + 40f * MathF.Sin(a);
            if (i == 0) b.MoveTo(x, y);
            else b.LineTo(x, y);
        }
        return b.Close().Build();
    }

    // ---- path and flattening ----

    [Fact]
    public void EllipseFromCubics_StaysCloseToTheTrueCircle()
    {
        List<Polyline> lines = ShapeFactory.Ellipse(0, 0, 100, 100).Flatten(Affine2.Identity, 0.01f);
        Assert.Single(lines);
        Assert.True(lines[0].Closed);
        Assert.True(lines[0].Points.Length > 16);
        foreach (Vector2 p in lines[0].Points) Assert.InRange(p.Length(), 99.95f, 100.05f);   // kappa error (≈0.027) + float noise
    }

    [Fact]
    public void Flatten_StaysWithinTolerance_ForRandomCubics()
    {
        var random = new Random(7);                                    // fixed seed: the same 100 curves every run
        const float tolerance = 0.25f;
        for (int k = 0; k < 100; k++)
        {
            float[] v = Enumerable.Range(0, 8).Select(_ => (float)(random.NextDouble() * 200.0)).ToArray();
            VectorPath path = new PathBuilder().MoveTo(v[0], v[1]).CubicTo(v[2], v[3], v[4], v[5], v[6], v[7]).Build();
            Vector2[] poly = path.Flatten(Affine2.Identity, tolerance)[0].Points;

            for (int s = 0; s <= 400; s++)
            {
                Vector2 q = VectorPath.Cubic(new(v[0], v[1]), new(v[2], v[3]), new(v[4], v[5]), new(v[6], v[7]), s / 400f);
                float best = float.MaxValue;
                for (int i = 0; i + 1 < poly.Length; i++) best = MathF.Min(best, DistanceToSegment(q, poly[i], poly[i + 1]));
                Assert.True(best <= tolerance + 0.001f, $"curve {k}, t={s / 400f}: {best}");
            }
        }
    }

    private static float DistanceToSegment(Vector2 p, Vector2 a, Vector2 b)
    {
        Vector2 ab = b - a;
        float t = Math.Clamp(Vector2.Dot(p - a, ab) / ab.LengthSquared(), 0f, 1f);
        return (p - (a + t * ab)).Length();
    }

    [Fact]
    public void Flatten_AppliesTheTransformToControlPoints()
    {
        List<Polyline> lines = ShapeFactory.Rectangle(0, 0, 10, 5).Flatten(Affine2.Translation(3, 4));
        Assert.Equal(new Vector2(3, 4), lines[0].Points[0]);
        Assert.Equal(new Vector2(13, 9), lines[0].Points[2]);
        Assert.True(lines[0].Closed);
    }

    [Fact]
    public void Flatten_SkipsLoneMoveButKeepsAZeroLengthSegment()
    {
        Assert.Empty(new PathBuilder().MoveTo(5, 5).Build().Flatten(Affine2.Identity));
        List<Polyline> dot = new PathBuilder().MoveTo(5, 5).LineTo(5, 5).Build().Flatten(Affine2.Identity);
        Assert.Single(dot);
        Assert.Single(dot[0].Points);
    }

    [Fact]
    public void QuadTo_IsStoredAsTheEqualCubic()
    {
        VectorPath q = new PathBuilder().MoveTo(0, 0).QuadTo(50, 100, 100, 0).Build();
        foreach (Vector2 p in q.Flatten(Affine2.Identity, 0.05f)[0].Points) Assert.InRange(p.Y, 2f * p.X - p.X * p.X / 50f - 0.01f, 2f * p.X - p.X * p.X / 50f + 0.01f);
    }

    [Fact]
    public void Builder_RejectsNonFiniteCoordinatesAndDrawingBeforeMove()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => new PathBuilder().MoveTo(float.NaN, 0));
        Assert.Throws<InvalidOperationException>(() => new PathBuilder().LineTo(1, 1));
    }

    // ---- shapes: area against the closed formula ----

    [Fact]
    public void Rectangle_OnWholePixelsIsExact()
    {
        SelectionMask m = Fill(ShapeFactory.Rectangle(3, 2, 10, 6));
        Assert.Equal(60.0, Area(m));
        Assert.Equal(255, m[3, 2]);
        Assert.Equal(0, m[2, 2]);
    }

    [Fact]
    public void Rectangle_WithFractionalEdges_GivesFractionalCoverage()
    {
        SelectionMask m = Fill(ShapeFactory.Rectangle(0.5f, 0.5f, 3, 3));
        Assert.InRange(Area(m), 8.95, 9.05);
        Assert.InRange((int)m[0, 0], 63, 65);                          // a quarter of the pixel is covered
    }

    [Fact]
    public void Ellipse_AreaMatchesPiAB()
    {
        double area = Area(Fill(ShapeFactory.Ellipse(50, 50, 40, 25)));
        Assert.InRange(area / (Math.PI * 40 * 25), 0.995, 1.005);
    }

    [Fact]
    public void RoundedRectangle_AreaMatchesFormula_AndHugeRadiiAreClamped()
    {
        double expected = 80 * 50 - (4 - Math.PI) * 12 * 12;
        Assert.InRange(Area(Fill(ShapeFactory.RoundedRectangle(10, 20, 80, 50, 12, 12))) / expected, 0.995, 1.005);

        // Radii are clamped separately to half the width (30) and half the height (10): the four corners become quarter ellipses.
        double clamped = Area(Fill(ShapeFactory.RoundedRectangle(10, 10, 60, 20, 1000, 1000)));
        Assert.InRange(clamped / (60 * 20 - (4 - Math.PI) * 30 * 10), 0.99, 1.01);
    }

    [Fact]
    public void RegularPolygon_AreaMatchesFormula()
    {
        VectorPath hexagon = ShapeFactory.RegularPolygon(50, 50, 30, 6);
        Assert.Equal(7, hexagon.Verbs.Count);                          // Move, 5 × Line, Close
        double expected = 3 * Math.Sqrt(3) / 2 * 30 * 30;
        Assert.InRange(Area(Fill(hexagon)) / expected, 0.995, 1.005);
    }

    [Fact]
    public void Star_AreaMatchesFormula()
    {
        VectorPath star = ShapeFactory.Star(50, 50, 40, 16, 5);
        Assert.Equal(10, star.Flatten(Affine2.Identity)[0].Points.Length);
        double expected = 5 * 40 * 16 * Math.Sin(Math.PI / 5);         // n · R · r · sin(π/n)
        Assert.InRange(Area(Fill(star)) / expected, 0.993, 1.007);
    }

    [Fact]
    public void ShapeFactory_RejectsBadSizesAndCounts()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => ShapeFactory.Rectangle(0, 0, -1, 5));
        Assert.Throws<ArgumentOutOfRangeException>(() => ShapeFactory.Ellipse(0, 0, float.NaN, 5));
        Assert.Throws<ArgumentOutOfRangeException>(() => ShapeFactory.RegularPolygon(0, 0, 10, 2));
        Assert.Throws<ArgumentOutOfRangeException>(() => ShapeFactory.Star(0, 0, 10, 4, 1000000));
    }

    [Fact]
    public void FillRule_DecidesTheCentreOfAPentagram()
    {
        Assert.Equal(255, Fill(Pentagram(), 100, FillRule.NonZero)[50, 50]);
        Assert.Equal(0, Fill(Pentagram(), 100, FillRule.EvenOdd)[50, 50]);
    }

    // ---- stroke ----

    [Fact]
    public void Stroke_CapsAddTheExpectedArea()
    {
        VectorPath line = ShapeFactory.Line(10, 10, 50, 10);
        Assert.InRange(Area(Stroke(line, StrokeOnly(6, LineCap.Butt))), 239.0, 241.0);                  // 40 × 6
        Assert.InRange(Area(Stroke(line, StrokeOnly(6, LineCap.Square))), 275.0, 277.0);                // 46 × 6
        Assert.InRange(Area(Stroke(line, StrokeOnly(6, LineCap.Round))) / (240 + Math.PI * 9), 0.995, 1.005);
    }

    [Fact]
    public void Stroke_JoinsAddTheExpectedCornerArea()
    {
        VectorPath corner = Poly((10, 10), (40, 10), (40, 40));
        Assert.InRange(Area(Stroke(corner, StrokeOnly(6, join: LineJoin.Miter))), 359.0, 361.0);        // 351 + 3×3 square
        Assert.InRange(Area(Stroke(corner, StrokeOnly(6, join: LineJoin.Bevel))), 354.5, 356.5);        // 351 + 4.5 triangle
        Assert.InRange(Area(Stroke(corner, StrokeOnly(6, join: LineJoin.Round))), 357.0, 359.0);        // 351 + π·9/4
        // 1/sin(45°) = 1.414 > 1.2 ⇒ the miter is cut to a bevel.
        Assert.InRange(Area(Stroke(corner, StrokeOnly(6, join: LineJoin.Miter, limit: 1.2f))), 354.5, 356.5);
    }

    [Fact]
    public void Stroke_VerySharpAngle_FallsBackToBevelUnlessTheLimitIsHuge()
    {
        VectorPath spike = Poly((10, 50), (90, 50), (10, 44));
        PixelRect limited = Stroke(spike, StrokeOnly(6, limit: 4f), 300, 100).Bounds;
        PixelRect huge = Stroke(spike, StrokeOnly(6, limit: 100f), 300, 100).Bounds;
        Assert.True(limited.Right <= 93, $"bevel stays near the corner: {limited.Right}");
        Assert.True(huge.Right > 150, $"a miter spike is long: {huge.Right}");
    }

    [Fact]
    public void Stroke_ClosedShapeHasNoCapsAndJoinsEveryCorner()
    {
        Assert.InRange(Area(Stroke(ShapeFactory.Rectangle(20, 20, 40, 40), StrokeOnly(6))), 959.0, 961.0);   // 46² − 34²
    }

    [Fact]
    public void Stroke_ZeroLengthSubpath_IsADotOnlyWithRoundOrSquareCaps()
    {
        VectorPath dot = new PathBuilder().MoveTo(50, 50).LineTo(50, 50).Build();
        Assert.InRange(Area(Stroke(dot, StrokeOnly(10, LineCap.Round))) / (Math.PI * 25), 0.98, 1.02);
        Assert.InRange(Area(Stroke(dot, StrokeOnly(10, LineCap.Square))), 99.0, 101.0);
        Assert.Equal(0.0, Area(Stroke(dot, StrokeOnly(10, LineCap.Butt))));
    }

    [Fact]
    public void Stroke_IsMeasuredInPixels_NotScaledByTheTransform()
    {
        VectorObject obj = VectorObject.Create("t", ShapeFactory.Line(10, 10, 20, 10), StrokeOnly(6), Affine2.Scale(3, 3));
        Assert.InRange(Area(VectorRenderer.Rasterize(obj, 100, 100).Stroke), 179.0, 181.0);              // length 30 × width 6
    }

    [Fact]
    public void Stroke_RejectsInvalidSettingsWithoutThrowing()
    {
        VectorPath line = ShapeFactory.Line(10, 10, 50, 10);
        Assert.Null(VectorRenderer.Rasterize(VectorObject.Create("t", line, StrokeOnly(float.NaN)), 100, 100).Stroke);   // no stroke at all
        Assert.Null(VectorRenderer.Rasterize(VectorObject.Create("t", line, StrokeOnly(-3)), 100, 100).Stroke);
        VectorStyle badDash = StrokeOnly(6) with { Dash = new float[] { 5, -1 } };
        Assert.InRange(Area(Stroke(line, badDash)), 239.0, 241.0);                                      // invalid dash = solid line
    }

    // ---- dashes ----

    private static double Length(IEnumerable<Polyline> lines) =>
        lines.Sum(l => l.Points.Zip(l.Points.Skip(1), (a, b) => (double)(b - a).Length()).Sum());

    [Fact]
    public void Dasher_CutsTheExpectedPieces()
    {
        Polyline[] line = [new Polyline([new Vector2(0, 0), new Vector2(100, 0)], false)];
        List<Polyline> plain = Dasher.Apply(line, [10f, 10f], 0f);
        Assert.Equal(5, plain.Count);
        Assert.InRange(Length(plain), 49.99, 50.01);

        List<Polyline> shifted = Dasher.Apply(line, [10f, 10f], 5f);                 // starts 5 px into the first dash
        Assert.Equal(6, shifted.Count);
        Assert.InRange(Length(shifted), 49.99, 50.01);
        Assert.InRange(Length([shifted[0]]), 4.99, 5.01);

        Assert.Equal(5, Dasher.Apply(line, [10f], 0f).Count);                         // odd pattern is repeated: [10] = [10, 10]
        Assert.Single(Dasher.Apply(line, [0f, 0f], 0f));                              // all zeros: ignored

        // [5, 10, 5] is odd, so the real cycle is [5, 10, 5, 5, 10, 5] (length 40). Offset 20 is the middle of it: the first piece is a gap of 5.
        List<Polyline> odd = Dasher.Apply(line, [5f, 10f, 5f], 20f);
        Assert.InRange(odd[0].Points[0].X, 4.99f, 5.01f);
    }

    [Fact]
    public void Dasher_ZeroLengthDashesWithRoundCapsMakeDots()
    {
        Polyline[] line = [new Polyline([new Vector2(10, 10), new Vector2(110, 10)], false)];
        Assert.Equal(10, Dasher.Apply(line, [0f, 10f], 0f).Count);
        var style = StrokeOnly(4, LineCap.Round) with { Dash = new float[] { 0, 10 } };
        Assert.InRange(Area(Stroke(Poly((10, 10), (110, 10)), style, 120, 30)) / (10 * Math.PI * 4), 0.97, 1.03);
    }

    [Fact]
    public void Dasher_ClosedShapeKeepsTotalDashLength()
    {
        Polyline[] square = [new Polyline([new Vector2(0, 0), new Vector2(40, 0), new Vector2(40, 40), new Vector2(0, 40)], true)];
        Assert.InRange(Length(Dasher.Apply(square, [8f, 8f], 0f)), 79.9, 80.1);       // perimeter 160 → half is painted
    }

    // ---- hit-testing ----

    [Fact]
    public void HitTest_FillStrokeAndRule()
    {
        VectorObject box = VectorObject.Create("box", ShapeFactory.Rectangle(10, 10, 30, 20), FillOnly());
        Assert.True(VectorRenderer.HitTest(box, new Vector2(20, 20)));
        Assert.False(VectorRenderer.HitTest(box, new Vector2(50, 20)));

        VectorObject star = VectorObject.Create("star", Pentagram(), FillOnly(FillRule.EvenOdd));
        Assert.False(VectorRenderer.HitTest(star, new Vector2(50, 50)));              // the hole of an even-odd pentagram
        Assert.True(VectorRenderer.HitTest(star with { Style = FillOnly() }, new Vector2(50, 50)));

        VectorObject line = VectorObject.Create("line", ShapeFactory.Line(10, 10, 90, 10), StrokeOnly(6));
        Assert.True(VectorRenderer.HitTest(line, new Vector2(50, 12), 0f));
        Assert.False(VectorRenderer.HitTest(line, new Vector2(50, 20), 2f));
        Assert.False(VectorRenderer.HitTest(line with { Visible = false }, new Vector2(50, 10)));
    }

    // ---- scene, editor, undo ----

    [Fact]
    public void Scene_IsImmutableAndKeepsTheZOrder()
    {
        VectorObject a = VectorObject.Create("a", ShapeFactory.Rectangle(0, 0, 5, 5)), b = VectorObject.Create("b", ShapeFactory.Rectangle(0, 0, 5, 5));
        VectorScene s0 = VectorScene.Empty, s1 = s0.Add(a), s2 = s1.Add(b);
        Assert.Equal(0, s0.Count);
        Assert.Equal(1, s1.Count);
        Assert.Equal(new[] { "a", "b" }, s2.Objects.Select(o => o.Name).ToArray());
        Assert.Equal(new[] { "b", "a" }, s2.Reorder(a.Id, 5).Objects.Select(o => o.Name).ToArray());            // the index is clamped
        Assert.Same(s2, s2.Remove(Guid.NewGuid()));
        Assert.Throws<ArgumentException>(() => s2.Add(a));
    }

    [Fact]
    public void Scene_HitTestReturnsTheTopmostObject()
    {
        VectorObject low = VectorObject.Create("low", ShapeFactory.Rectangle(0, 0, 50, 50), FillOnly());
        VectorObject high = VectorObject.Create("high", ShapeFactory.Rectangle(20, 20, 50, 50), FillOnly());
        VectorScene scene = VectorScene.Empty.Add(low).Add(high);
        Assert.Equal("high", scene.HitTest(new Vector2(30, 30))?.Name);
        Assert.Equal("low", scene.HitTest(new Vector2(5, 5))?.Name);
        Assert.Null(scene.HitTest(new Vector2(90, 90)));
    }

    [Fact]
    public void Editor_EveryChangeIsOneUndoStep()
    {
        var history = new UndoStack();
        var editor = new VectorSceneEditor(history);
        int changes = 0;
        editor.Changed += () => changes++;

        VectorObject a = VectorObject.Create("a", ShapeFactory.Rectangle(0, 0, 10, 10));
        editor.Add(a);
        Assert.True(editor.Update(a.Id, o => o with { Style = o.Style with { Fill = new VectorColor(255, 0, 0) } }, "Recolor"));
        Assert.False(editor.Update(a.Id, o => o));                                       // identical result: no step
        Assert.False(editor.Update(Guid.NewGuid(), o => o));
        Assert.Equal(2, history.UndoCount);

        Assert.Equal(new VectorColor(255, 0, 0), editor.Scene.Find(a.Id)!.Style.Fill);
        history.Undo();
        Assert.Equal(new VectorColor(0x33, 0x66, 0xCC), editor.Scene.Find(a.Id)!.Style.Fill);
        history.Undo();
        Assert.Equal(0, editor.Scene.Count);
        history.Redo();
        history.Redo();
        Assert.Equal(new VectorColor(255, 0, 0), editor.Scene.Find(a.Id)!.Style.Fill);
        Assert.Equal(6, changes);                                                         // add, update, undo, undo, redo, redo

        Assert.True(editor.Update(a.Id, o => o with { Id = Guid.NewGuid(), Name = "renamed" }));
        Assert.Equal("renamed", editor.Scene.Find(a.Id)!.Name);                          // the id cannot be changed by an edit
    }

    // ---- rendering ----

    [Fact]
    public void Render_PaintsInOrderWithAlphaOver_AndSkipsHiddenObjects()
    {
        VectorObject red = VectorObject.Create("red", ShapeFactory.Rectangle(0, 0, 20, 20), new VectorStyle { Fill = new VectorColor(255, 0, 0) });
        VectorObject blue = VectorObject.Create("blue", ShapeFactory.Rectangle(10, 10, 20, 20), new VectorStyle { Fill = new VectorColor(0, 0, 255, 128) });
        VectorObject hidden = VectorObject.Create("hidden", ShapeFactory.Rectangle(0, 0, 30, 30), new VectorStyle { Fill = new VectorColor(0, 255, 0) }) with { Visible = false };
        byte[] px = VectorRenderer.RenderStraight(VectorScene.Empty.Add(red).Add(blue).Add(hidden), 40, 40);

        int At(int x, int y) => (y * 40 + x) * 4;
        Assert.Equal(new byte[] { 255, 0, 0, 255 }, px[At(5, 5)..(At(5, 5) + 4)]);
        // blue 50.2 % over opaque red, straight result: r = 255·(1−a), b = 255·a with a = 128/255.
        Assert.InRange((int)px[At(15, 15)], 126, 128);
        Assert.Equal(0, px[At(15, 15) + 1]);
        Assert.InRange((int)px[At(15, 15) + 2], 127, 129);
        Assert.Equal(255, px[At(15, 15) + 3]);
        Assert.Equal(0, px[At(35, 35) + 3]);                                              // nothing there (the green one is hidden)
    }

    [Fact]
    public void Render_IsDeterministic_AndRotationKeepsArea()
    {
        VectorObject rotated = VectorObject.Create("r", ShapeFactory.Rectangle(40, 45, 20, 10), FillOnly(), Affine2.Rotation(45, 50, 50));
        VectorScene scene = VectorScene.Empty.Add(rotated).Add(VectorObject.Create("s", ShapeFactory.Star(30, 30, 20, 8, 7), StrokeOnly(3, LineCap.Round, LineJoin.Round)));
        Assert.True(VectorRenderer.RenderStraight(scene, 100, 100).AsSpan().SequenceEqual(VectorRenderer.RenderStraight(scene, 100, 100)));
        Assert.InRange(Area(VectorRenderer.Rasterize(rotated, 100, 100).Fill) / 200.0, 0.99, 1.01);
    }

    [Fact]
    public void Rasterize_NonFiniteTransform_DrawsNothingAndDoesNotThrow()
    {
        var bad = VectorObject.Create("bad", ShapeFactory.Rectangle(0, 0, 10, 10), FillOnly(), new Affine2(double.NaN, 0, 0, 1, 0, 0));
        ShapeCoverage c = VectorRenderer.Rasterize(bad, 50, 50);
        Assert.Null(c.Fill);
        Assert.Null(c.Stroke);
    }

    [Fact]
    public void Commit_PaintsTheLayerAsOneUndoStep()
    {
        var surface = new CpuLayerSurface(64, 64);
        surface.Fill(new PixelRect(0, 0, 64, 64), new Vector4(1, 1, 1, 1));
        var layer = new Layer(Guid.NewGuid(), "L", surface);
        var history = new UndoStack();
        VectorScene scene = VectorScene.Empty.Add(VectorObject.Create("r", ShapeFactory.Rectangle(10, 10, 20, 20), new VectorStyle { Fill = new VectorColor(255, 0, 0) }));

        StrokeCommit done = VectorRenderer.Commit(layer, scene);
        Assert.Equal(StrokeCommitStatus.Committed, done.Status);
        history.Push(done.Command!);
        Assert.Equal(new Vector4(1, 0, 0, 1), surface.Pixel(15, 15));
        Assert.Equal(new Vector4(1, 1, 1, 1), surface.Pixel(5, 5));

        history.Undo();
        Assert.Equal(new Vector4(1, 1, 1, 1), surface.Pixel(15, 15));
        history.Redo();
        Assert.Equal(new Vector4(1, 0, 0, 1), surface.Pixel(15, 15));
    }

    [Fact]
    public void Commit_RespectsLockedHiddenAndEmpty()
    {
        var layer = new Layer(Guid.NewGuid(), "L", new CpuLayerSurface(16, 16));
        VectorScene scene = VectorScene.Empty.Add(VectorObject.Create("r", ShapeFactory.Rectangle(2, 2, 8, 8)));
        Assert.Equal(StrokeCommitStatus.NoLayer, VectorRenderer.Commit(null, scene).Status);
        Assert.Equal(StrokeCommitStatus.NothingChanged, VectorRenderer.Commit(layer, VectorScene.Empty).Status);
        layer.Locked = true;
        Assert.Equal(StrokeCommitStatus.LayerLocked, VectorRenderer.Commit(layer, scene).Status);
        layer.Locked = false;
        layer.Visible = false;
        Assert.Equal(StrokeCommitStatus.LayerHidden, VectorRenderer.Commit(layer, scene).Status);
    }

    // ---- SDF twin ----

    [Fact]
    public void RoundedRectSdf_AgreesWithTheScanlineRaster()
    {
        const int size = 64;
        SelectionMask mask = Fill(ShapeFactory.RoundedRectangle(2, 12, 60, 40, 10, 10), size);
        double sum = 0, max = 0;
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                float d = ShapeSdf.RoundedRect(new Vector2(x + 0.5f - 32f, y + 0.5f - 32f), new Vector2(30, 20), 10);
                double diff = Math.Abs(ShapeSdf.Coverage(d) - mask[x, y] / 255.0);
                sum += diff;
                max = Math.Max(max, diff);
            }
        }
        Assert.True(sum / (size * size) < 0.01, $"mean difference {sum / (size * size):F4}");
        Assert.True(max < 0.3, $"largest difference {max:F3}");
    }

    [Fact]
    public void CapsuleSdf_AgreesWithARoundCappedStroke()
    {
        double sdf = 0;
        for (int y = 0; y < 60; y++)
            for (int x = 0; x < 100; x++)
                sdf += ShapeSdf.Coverage(ShapeSdf.Capsule(new Vector2(x + 0.5f, y + 0.5f), new Vector2(20, 30), new Vector2(80, 30), 5));
        double raster = Area(Stroke(ShapeFactory.Line(20, 30, 80, 30), StrokeOnly(10, LineCap.Round), 100, 60));
        Assert.InRange(sdf / raster, 0.98, 1.02);
    }
}

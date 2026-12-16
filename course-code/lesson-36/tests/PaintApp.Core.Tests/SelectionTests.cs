using System.Numerics;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Tests;

public class SelectionTests
{
    private const int W = 40;
    private const int H = 30;

    private static SelectionMask Box(int x0, int y0, int x1, int y1) => SelectionShapes.Rectangle(W, H, x0, y0, x1, y1);

    private static double Area(SelectionMask m)
    {
        double sum = 0;
        foreach (byte b in m.Coverage) sum += b / 255.0;
        return sum;
    }

    // ---------- shapes ----------

    [Fact]
    public void Rectangle_WithIntegerEdges_IsExactlyBinary()
    {
        SelectionMask m = Box(5, 4, 15, 10);
        Assert.Equal(255, m[5, 4]);
        Assert.Equal(255, m[14, 9]);
        Assert.Equal(0, m[15, 9]);
        Assert.Equal(0, m[14, 10]);
        Assert.Equal(60.0, Area(m), 1e-9);
        Assert.Equal(new PixelRect(5, 4, 10, 6), m.Bounds);
    }

    [Fact]
    public void Rectangle_WithFractionalEdges_CoverageIsTheCoveredArea()
    {
        SelectionMask m = SelectionShapes.Rectangle(W, H, 1.5f, 2.25f, 4.75f, 3.5f);
        Assert.Equal(MathF.Round(0.5f * 0.75f * 255f), m[1, 2]);    // corner pixel: 0.5 wide x 0.75 tall
        Assert.Equal(MathF.Round(1f * 0.75f * 255f), m[2, 2]);      // top edge pixel
        Assert.Equal(MathF.Round(0.75f * 0.5f * 255f), m[4, 3]);    // bottom-right corner: 0.75 wide x 0.5 tall
        Assert.Equal((3.25 * 1.25), Area(m), 0.02);
    }

    [Fact]
    public void Rectangle_AcceptsSwappedCorners()
    {
        Assert.Equal(Box(5, 4, 15, 10).Coverage.ToArray(), SelectionShapes.Rectangle(W, H, 15, 10, 5, 4).Coverage.ToArray());
    }

    [Theory]
    [InlineData(10f, 10f)]
    [InlineData(14.5f, 6.25f)]
    [InlineData(3f, 9f)]
    public void Ellipse_AreaIsPiRxRy_WithinOnePercent(float rx, float ry)
    {
        var m = SelectionShapes.Ellipse(80, 60, 40f, 30f, rx, ry);
        Assert.Equal(Math.PI * rx * ry, Area(m), Math.PI * rx * ry * 0.01);
    }

    [Fact]
    public void Ellipse_IsInsideAtTheCenter_OutsideAtTheCorner_AndSoftOnTheEdge()
    {
        var m = SelectionShapes.Ellipse(40, 40, 20f, 20f, 10f, 10f);
        Assert.Equal(255, m[20, 20]);
        Assert.Equal(0, m[0, 0]);
        Assert.Equal(0, m[20, 5]);              // 15 px from the center
        Assert.Equal(255, m[20, 11]);           // 9 px from the center, well inside
        bool soft = false;
        for (int x = 0; x < 40; x++) soft |= m[x, 20] is > 0 and < 255;
        Assert.True(soft); // anti-aliased edge
    }

    [Fact]
    public void Ellipse_WithZeroRadius_IsEmpty()
    {
        Assert.True(SelectionShapes.Ellipse(W, H, 10f, 10f, 0f, 5f).IsEmpty);
    }

    private static Vector2[] Pentagram(float cx, float cy, float r)
    {
        var p = new Vector2[5];
        for (int i = 0; i < 5; i++)
        {
            float t = -MathF.PI / 2 + i * 4 * MathF.PI / 5; // every second vertex of a pentagon
            p[i] = new Vector2(cx + r * MathF.Cos(t), cy + r * MathF.Sin(t));
        }
        return p;
    }

    [Fact]
    public void Polygon_EvenOddLeavesTheStarCenterEmpty_NonZeroFillsIt()
    {
        Vector2[] star = Pentagram(50f, 50f, 40f);
        var evenOdd = SelectionShapes.Polygon(100, 100, star, FillRule.EvenOdd);
        var nonZero = SelectionShapes.Polygon(100, 100, star, FillRule.NonZero);

        Assert.Equal(0, evenOdd[50, 50]);   // the inner pentagon is a hole
        Assert.Equal(255, nonZero[50, 50]); // winding number 2 there
        Assert.Equal(255, evenOdd[50, 20]); // a tip of the star is filled in both
        Assert.Equal(255, nonZero[50, 20]);
        Assert.True(Area(nonZero) > Area(evenOdd));
    }

    [Fact]
    public void Polygon_OfAnAxisAlignedBox_MatchesTheRectangle()
    {
        // edges on multiples of 1/2 are exactly representable by 4 sample lines per row and by the exact horizontal coverage
        Vector2[] box = [new(2.5f, 1.5f), new(7.5f, 1.5f), new(7.5f, 4.5f), new(2.5f, 4.5f)];
        var polygon = SelectionShapes.Polygon(W, H, box, FillRule.EvenOdd);
        var rectangle = SelectionShapes.Rectangle(W, H, 2.5f, 1.5f, 7.5f, 4.5f);
        Assert.Equal(rectangle.Coverage.ToArray(), polygon.Coverage.ToArray());
    }

    [Fact]
    public void Polygon_WithFewerThanThreePoints_IsEmpty_AndOutsideTheCanvasIsClipped()
    {
        Assert.True(SelectionShapes.Polygon(W, H, [new Vector2(1, 1), new Vector2(5, 5)], FillRule.NonZero).IsEmpty);

        Vector2[] big = [new(-100, -100), new(1000, -100), new(1000, 1000), new(-100, 1000)];
        Assert.Equal(W * H, Area(SelectionShapes.Polygon(W, H, big, FillRule.NonZero)), 1e-9);
    }

    [Fact]
    public void Polygon_WindingDirectionDoesNotMatter_UpToFloatRounding()
    {
        Vector2[] a = [new(3.2f, 2.1f), new(30.7f, 5.5f), new(12.3f, 25.9f)];
        Vector2[] b = a.Reverse().ToArray();
        ReadOnlySpan<byte> first = SelectionShapes.Polygon(W, H, a, FillRule.NonZero).Coverage;
        ReadOnlySpan<byte> second = SelectionShapes.Polygon(W, H, b, FillRule.NonZero).Coverage;
        for (int i = 0; i < first.Length; i++)
            Assert.True(Math.Abs(first[i] - second[i]) <= 1, $"pixel {i}: {first[i]} vs {second[i]}"); // the crossing x is computed from the other end of the edge
    }

    // ---------- combining ----------

    [Fact]
    public void Combine_Formulas_OnAKnownPair()
    {
        var a = new SelectionMask(1, 1, [128]);
        var b = new SelectionMask(1, 1, [128]);
        Assert.Equal(128, a.Combine(b, SelectionOp.Replace)[0, 0]);
        Assert.Equal(192, a.Combine(b, SelectionOp.Add)[0, 0]);        // 255 - 127*127/255 = 191.7
        Assert.Equal(64, a.Combine(b, SelectionOp.Subtract)[0, 0]);    // 128 * 127 / 255
        Assert.Equal(64, a.Combine(b, SelectionOp.Intersect)[0, 0]);   // 128 * 128 / 255
    }

    [Fact]
    public void Combine_OnBinaryMasks_IsUnionDifferenceAndIntersection()
    {
        var rng = new Random(2024);
        var da = new byte[W * H];
        var db = new byte[W * H];
        for (int i = 0; i < da.Length; i++)
        {
            da[i] = rng.Next(2) == 0 ? (byte)0 : (byte)255;
            db[i] = rng.Next(2) == 0 ? (byte)0 : (byte)255;
        }
        var a = new SelectionMask(W, H, da);
        var b = new SelectionMask(W, H, db);

        SelectionMask add = a.Combine(b, SelectionOp.Add), sub = a.Combine(b, SelectionOp.Subtract), and = a.Combine(b, SelectionOp.Intersect);
        for (int i = 0; i < da.Length; i++)
        {
            bool x = da[i] == 255, y = db[i] == 255;
            Assert.Equal(x || y ? 255 : 0, add.Coverage[i]);
            Assert.Equal(x && !y ? 255 : 0, sub.Coverage[i]);
            Assert.Equal(x && y ? 255 : 0, and.Coverage[i]);
        }
    }

    [Fact]
    public void Combine_WithAnotherSize_Throws()
    {
        Assert.Throws<ArgumentException>(() => Box(0, 0, 5, 5).Combine(SelectionMask.All(W + 1, H), SelectionOp.Add));
    }

    [Fact]
    public void Invert_TwiceIsTheIdentity_AndInvertingNothingGivesEverything()
    {
        SelectionMask m = SelectionShapes.Ellipse(W, H, 20f, 15f, 9.3f, 6.1f);
        Assert.Equal(m.Coverage.ToArray(), m.Invert().Invert().Coverage.ToArray());
        Assert.Equal(W * H, Area(SelectionMask.Empty(W, H).Invert()), 1e-9);
        Assert.True(SelectionMask.All(W, H).Invert().IsEmpty);
    }

    [Fact]
    public void Bounds_AreTight_AndEmptyMaskHasNone()
    {
        Assert.True(SelectionMask.Empty(W, H).IsEmpty);
        var single = new SelectionMask(3, 2, [0, 0, 0, 0, 1, 0]);
        Assert.Equal(new PixelRect(1, 1, 1, 1), single.Bounds);
    }

    [Fact]
    public void Constructor_RejectsAWrongLength()
    {
        Assert.Throws<ArgumentException>(() => new SelectionMask(3, 3, new byte[8]));
    }

    // ---------- feather ----------

    [Fact]
    public void Feather_WithZeroRadius_ReturnsTheSameObject_AndSelectAllStaysAll()
    {
        SelectionMask m = Box(5, 5, 20, 20);
        Assert.Same(m, m.Feather(0f));
        Assert.Equal(W * H, Area(SelectionMask.All(W, H).Feather(6f)), 1e-9);
    }

    [Fact]
    public void Feather_PreservesTheTotalCoverage_WhenFarFromTheBorder()
    {
        var m = SelectionShapes.Rectangle(100, 100, 40f, 40f, 60f, 60f);
        double before = Area(m);
        double after = Area(m.Feather(8f));
        Assert.Equal(before, after, before * 0.01);
    }

    [Fact]
    public void Feather_MakesTheEdgeHalfAtTheOldBoundary_AndFallsMonotonically()
    {
        var m = SelectionShapes.Rectangle(100, 20, 0f, 0f, 50f, 20f).Feather(10f); // vertical edge at x = 50
        Assert.InRange(m[49, 10], 100, 140);
        Assert.InRange(m[50, 10], 115, 155);
        for (int x = 1; x < 100; x++) Assert.True(m[x, 10] <= m[x - 1, 10], $"not monotonic at x={x}");
        Assert.Equal(255, m[0, 10]); // far inside, and the canvas border is replicated
        Assert.Equal(0, m[99, 10]);
    }

    [Fact]
    public void Feather_WiderRadiusGivesAWiderTransition()
    {
        static int Width(SelectionMask m) { int n = 0; for (int x = 0; x < m.Width; x++) if (m[x, 10] is > 3 and < 252) n++; return n; }
        var edge = SelectionShapes.Rectangle(200, 20, 0f, 0f, 100f, 20f);
        Assert.True(Width(edge.Feather(4f)) < Width(edge.Feather(12f)));
    }

    // ---------- restricting an edit ----------

    private static byte[] Solid(int w, int h, byte value)
    {
        var data = new byte[w * h * 4];
        Array.Fill(data, value);
        return data;
    }

    [Fact]
    public void Restrict_KeepsOutsidePixels_TakesInsidePixels_AndBlendsTheSoftEdge()
    {
        var selection = new SelectionMask(3, 1, [0, 128, 255]);
        byte[] before = Solid(3, 1, 0);
        byte[] after = Solid(3, 1, 200);
        byte[] result = SelectionClip.Restrict(selection, new PixelRect(0, 0, 3, 1), before, after);

        Assert.All(result.AsSpan(0, 4).ToArray(), v => Assert.Equal(0, v));
        Assert.All(result.AsSpan(4, 4).ToArray(), v => Assert.Equal(100, v)); // 200 * 128 / 255 = 100.4
        Assert.All(result.AsSpan(8, 4).ToArray(), v => Assert.Equal(200, v));
    }

    [Fact]
    public void Restrict_WithNoSelection_ReturnsTheEditUnchanged()
    {
        byte[] after = Solid(2, 2, 77);
        Assert.Same(after, SelectionClip.Restrict(null, new PixelRect(0, 0, 2, 2), Solid(2, 2, 0), after));
    }

    [Fact]
    public void Restrict_WithBottomFirstRows_ReadsTheSelectionUpsideDown()
    {
        // 1 x 2 patch; the selection selects only the TOP canvas row (y = 0)
        var selection = new SelectionMask(1, 2, [255, 0]);
        byte[] before = Solid(1, 2, 0);
        byte[] after = Solid(1, 2, 200);

        byte[] top = SelectionClip.Restrict(selection, new PixelRect(0, 0, 1, 2), before, after, SurfaceRowOrder.TopFirst);
        Assert.Equal(200, top[0]); // first row = canvas y 0 = selected
        Assert.Equal(0, top[4]);

        byte[] bottom = SelectionClip.Restrict(selection, new PixelRect(0, 0, 1, 2), before, after, SurfaceRowOrder.BottomFirst);
        Assert.Equal(0, bottom[0]);   // first row = canvas y 1 = not selected
        Assert.Equal(200, bottom[4]); // second row = canvas y 0 = selected
    }

    [Fact]
    public void Restrict_RejectsPatchesOfTheWrongSize()
    {
        Assert.Throws<ArgumentException>(() => SelectionClip.Restrict(SelectionMask.All(2, 2), new PixelRect(0, 0, 2, 2), new byte[16], new byte[15]));
    }

    [Fact]
    public void ClippedRect_ShrinksTheUndoPatchToTheSelection()
    {
        SelectionMask m = Box(10, 10, 20, 20);
        Assert.Equal(new PixelRect(15, 10, 5, 10), SelectionClip.ClippedRect(m, new PixelRect(15, 5, 20, 15)));
        Assert.Equal(new PixelRect(0, 0, 40, 30), SelectionClip.ClippedRect(null, new PixelRect(0, 0, 40, 30)));
        Assert.True(SelectionClip.ClippedRect(m, new PixelRect(30, 0, 5, 5)).IsEmpty);
    }

    // ---------- state and undo ----------

    [Fact]
    public void State_StartsWithNoSelection_ReplaceThenUndoRedo()
    {
        var undo = new UndoStack();
        var state = new SelectionState(W, H, undo);
        Assert.Null(state.Current);

        SelectionMask a = Box(2, 2, 10, 10);
        state.Apply(a, SelectionOp.Replace);
        Assert.Same(a, state.Current);

        undo.Undo();
        Assert.Null(state.Current);
        undo.Redo();
        Assert.Same(a, state.Current);
    }

    [Fact]
    public void State_AddSubtractIntersect_BuildOnTheCurrentSelection()
    {
        var undo = new UndoStack();
        var state = new SelectionState(W, H, undo);
        state.Apply(Box(0, 0, 10, 10), SelectionOp.Replace);
        state.Apply(Box(5, 0, 15, 10), SelectionOp.Add);
        Assert.Equal(150.0, Area(state.Current!), 1e-9);
        state.Apply(Box(0, 0, 5, 10), SelectionOp.Subtract);
        Assert.Equal(100.0, Area(state.Current!), 1e-9);
        state.Apply(Box(5, 0, 8, 10), SelectionOp.Intersect);
        Assert.Equal(30.0, Area(state.Current!), 1e-9);

        undo.Undo();
        Assert.Equal(100.0, Area(state.Current!), 1e-9);
    }

    [Fact]
    public void State_SubtractWithNoSelection_MeansEverythingExceptTheShape()
    {
        var state = new SelectionState(W, H, new UndoStack());
        state.Apply(Box(0, 0, 10, 10), SelectionOp.Subtract);
        Assert.Equal(W * H - 100.0, Area(state.Current!), 1e-9);
    }

    [Fact]
    public void State_DisjointIntersect_GivesAnEmptySelection_NotNull()
    {
        var state = new SelectionState(W, H, new UndoStack());
        state.Apply(Box(0, 0, 5, 5), SelectionOp.Replace);
        state.Apply(Box(10, 10, 15, 15), SelectionOp.Intersect);
        Assert.NotNull(state.Current);
        Assert.True(state.Current!.IsEmpty);
    }

    [Fact]
    public void State_SelectAllDeselectInvertFeather_AreUndoable_AndRaiseChanged()
    {
        var undo = new UndoStack();
        var state = new SelectionState(W, H, undo);
        int changes = 0;
        state.Changed += () => changes++;

        state.Invert();   // nothing selected: no-op
        Assert.Equal(0, undo.UndoCount);

        state.SelectAll();
        state.Apply(Box(5, 5, 15, 15), SelectionOp.Replace);
        state.Feather(4f);
        state.Invert();
        state.Deselect();
        Assert.Null(state.Current);
        Assert.Equal(5, undo.UndoCount);
        Assert.Equal(5, changes);

        while (undo.CanUndo) undo.Undo();
        Assert.Null(state.Current);
        while (undo.CanRedo) undo.Redo();
        Assert.Null(state.Current);
    }

    [Fact]
    public void State_RejectsAShapeOfAnotherSize()
    {
        var state = new SelectionState(W, H, new UndoStack());
        Assert.Throws<ArgumentException>(() => state.Apply(SelectionMask.All(W, H + 1), SelectionOp.Replace));
    }

    [Fact]
    public void Command_ReportsItsMemory()
    {
        var undo = new UndoStack();
        var state = new SelectionState(W, H, undo);
        state.Apply(Box(0, 0, 5, 5), SelectionOp.Replace);
        Assert.Equal(W * H, undo.Top!.SizeInBytes);
    }
}

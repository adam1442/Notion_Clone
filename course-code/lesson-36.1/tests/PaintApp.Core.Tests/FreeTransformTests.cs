using System.Numerics;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Transforms;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 29: Free Transform (Ctrl+T). Everything here runs without a window: the math is pure and the controller only edits a matrix.</summary>
public class FreeTransformTests
{
    private static readonly PixelRect Box = new(10, 20, 100, 50);
    private static readonly (double X, double Y) Center = (60, 45);

    private static void Near((double X, double Y) actual, (double X, double Y) expected, double eps = 1e-6)
    {
        Assert.True(Math.Abs(actual.X - expected.X) < eps && Math.Abs(actual.Y - expected.Y) < eps, $"expected ({expected.X}, {expected.Y}) but got ({actual.X}, {actual.Y})");
    }

    private static void Near(Affine2 a, Affine2 b, double eps = 1e-9)
    {
        Assert.True(
            Math.Abs(a.A - b.A) < eps && Math.Abs(a.B - b.B) < eps && Math.Abs(a.C - b.C) < eps &&
            Math.Abs(a.D - b.D) < eps && Math.Abs(a.E - b.E) < eps && Math.Abs(a.F - b.F) < eps, $"{a} != {b}");
    }

    private static Affine2 RandomMatrix(Random random)
    {
        double sx = 0.3 + random.NextDouble() * 2.5, sy = (0.3 + random.NextDouble() * 2.5) * (random.Next(2) == 0 ? 1 : -1);
        return Affine2.Scale(sx, sy, 40, 30).Then(Affine2.Rotation(random.NextDouble() * 360 - 180, 40, 30)).Then(Affine2.Translation(random.NextDouble() * 50, random.NextDouble() * 50));
    }

    // ───────────── decomposition ─────────────

    [Fact]
    public void Parts_OfIdentity_AreNeutral()
    {
        Assert.True(AffineParts.TryDecompose(Affine2.Identity, out AffineParts p));
        Assert.Equal(AffineParts.Identity, p);
    }

    [Fact]
    public void Parts_RoundTripRandomMatrices_IncludingMirrorsAndShear()
    {
        var random = new Random(7);
        for (int i = 0; i < 300; i++)
        {
            Affine2 m = RandomMatrix(random).Then(Affine2.Skew(random.NextDouble() * 40 - 20, 0, 5, 5));
            Assert.True(AffineParts.TryDecompose(m, out AffineParts p));
            Near(p.ToLinear() with { E = m.E, F = m.F }, m, 1e-9);
        }
    }

    [Fact]
    public void Parts_OfAMirror_HaveNegativeScaleY()
    {
        Assert.True(AffineParts.TryDecompose(Affine2.Scale(-1, 1), out AffineParts p));
        Assert.Equal(1.0, p.ScaleX, 9);
        Assert.Equal(-1.0, p.ScaleY, 9);
    }

    [Fact]
    public void Parts_OfACollapsedMatrix_Fail()
    {
        Assert.False(AffineParts.TryDecompose(new Affine2(1, 0, 2, 0, 0, 0), out _));
        Assert.False(AffineParts.TryDecompose(new Affine2(0, 0, 0, 0, 0, 0), out _));
    }

    // ───────────── scale ─────────────

    [Fact]
    public void Scale_Corner_FollowsThePointerAndKeepsTheOppositeCornerFixed_EvenWhenTheBoxIsRotated()
    {
        var random = new Random(11);
        TransformHandle[] corners = [TransformHandle.TopLeft, TransformHandle.TopRight, TransformHandle.BottomRight, TransformHandle.BottomLeft];
        for (int i = 0; i < 60; i++)
        {
            Affine2 start = RandomMatrix(random);
            TransformHandle handle = corners[i % 4];
            (double hx, double hy) = FreeTransformMath.LocalHandle(Box, handle);
            (double ax, double ay) = FreeTransformMath.LocalHandle(Box, FreeTransformMath.Opposite(handle));

            double kx = (0.2 + random.NextDouble() * 2.8) * (random.Next(4) == 0 ? -1 : 1);
            double ky = (0.2 + random.NextDouble() * 2.8) * (random.Next(4) == 0 ? -1 : 1);
            (double X, double Y) pointer = start.Apply(ax + (hx - ax) * kx, ay + (hy - ay) * ky);

            Affine2 result = FreeTransformMath.Scale(start, Box, handle, Center, pointer, TransformModifiers.None);
            Near(result.Apply(hx, hy), pointer);
            Near(result.Apply(ax, ay), start.Apply(ax, ay));
        }
    }

    [Fact]
    public void Scale_Shift_KeepsTheAspectRatio()
    {
        Affine2 m = FreeTransformMath.Scale(Affine2.Identity, Box, TransformHandle.BottomRight, Center, (210, 95), TransformModifiers.Shift);
        Assert.Equal(2.0, m.A, 9);
        Assert.Equal(2.0, m.D, 9);
        Near(m.Apply(10, 20), (10, 20));   // top-left corner is the anchor
    }

    [Fact]
    public void Scale_Alt_ScalesAroundThePivot()
    {
        Affine2 m = FreeTransformMath.Scale(Affine2.Identity, Box, TransformHandle.BottomRight, Center, (160, 95), TransformModifiers.Alt);
        Assert.Equal(2.0, m.A, 9);
        Assert.Equal(2.0, m.D, 9);
        Near(m.Apply(Center.X, Center.Y), Center);
    }

    [Fact]
    public void Scale_SideHandle_ChangesOneAxisOnly()
    {
        Affine2 m = FreeTransformMath.Scale(Affine2.Identity, Box, TransformHandle.Right, Center, (210, 999), TransformModifiers.None);
        Assert.Equal(2.0, m.A, 9);
        Assert.Equal(1.0, m.D, 9);
        Near(m.Apply(10, 45), (10, 45));
    }

    [Fact]
    public void Scale_PastTheAnchor_FlipsInsteadOfCollapsing()
    {
        Affine2 m = FreeTransformMath.Scale(Affine2.Identity, Box, TransformHandle.Right, Center, (-90, 45), TransformModifiers.None);
        Assert.Equal(-1.0, m.A, 9);
    }

    [Fact]
    public void Scale_OntoTheAnchor_IsClampedSoTheMatrixStaysInvertible()
    {
        Affine2 m = FreeTransformMath.Scale(Affine2.Identity, Box, TransformHandle.Right, Center, (10, 45), TransformModifiers.None);
        Assert.Equal(FreeTransformMath.MinScale, Math.Abs(m.A), 12);
        Assert.True(m.TryInvert(out _));
    }

    // ───────────── rotate, skew, move ─────────────

    [Fact]
    public void Rotate_QuarterTurnAroundThePivot_IsClockwiseOnScreen()
    {
        Affine2 m = FreeTransformMath.Rotate(Affine2.Identity, Center, (160, 45), (60, 145), TransformModifiers.None);
        Near(m.Apply(160, 45), (60, 145));
        Near(m.Apply(Center.X, Center.Y), Center);
    }

    [Fact]
    public void Rotate_Shift_SnapsTheResultingAngleToFifteenDegrees()
    {
        double r = 47 * Math.PI / 180;
        Affine2 m = FreeTransformMath.Rotate(Affine2.Identity, Center, (160, 45), (60 + 100 * Math.Cos(r), 45 + 100 * Math.Sin(r)), TransformModifiers.Shift);
        Assert.Equal(45.0, Math.Atan2(m.B, m.A) * 180 / Math.PI, 9);

        // the box already stands at 10°; dragging 40° more gives 50° → snaps to 45°, not to 10° + 45°
        Affine2 start = Affine2.Rotation(10, Center.X, Center.Y);
        double r2 = 40 * Math.PI / 180;
        Affine2 m2 = FreeTransformMath.Rotate(start, Center, (160, 45), (60 + 100 * Math.Cos(r2), 45 + 100 * Math.Sin(r2)), TransformModifiers.Shift);
        Assert.Equal(45.0, Math.Atan2(m2.B, m2.A) * 180 / Math.PI, 9);
    }

    [Fact]
    public void Rotate_AcrossTheBranchCut_TakesTheShortWay()
    {
        double from = 170 * Math.PI / 180, to = -170 * Math.PI / 180;
        Affine2 m = FreeTransformMath.Rotate(Affine2.Identity, Center, (60 + 100 * Math.Cos(from), 45 + 100 * Math.Sin(from)), (60 + 100 * Math.Cos(to), 45 + 100 * Math.Sin(to)), TransformModifiers.None);
        Assert.Equal(20.0, Math.Atan2(m.B, m.A) * 180 / Math.PI, 9);
    }

    [Fact]
    public void Skew_TopEdge_MovesTheHandleWithThePointerAndKeepsTheBottomEdge()
    {
        Affine2 m = FreeTransformMath.Skew(Affine2.Identity, Box, TransformHandle.Top, Center, (70, 20), TransformModifiers.None);
        Near(m.Apply(60, 20), (70, 20));
        Near(m.Apply(60, 70), (60, 70));
        Near(m.Apply(10, 70), (10, 70));
    }

    [Fact]
    public void Skew_RightEdge_ShearsVertically()
    {
        Affine2 m = FreeTransformMath.Skew(Affine2.Identity, Box, TransformHandle.Right, Center, (110, 65), TransformModifiers.None);
        Near(m.Apply(110, 45), (110, 65));
        Near(m.Apply(10, 45), (10, 45));
    }

    [Fact]
    public void Skew_OnACorner_IsIgnored()
    {
        Assert.Equal(Affine2.Identity, FreeTransformMath.Skew(Affine2.Identity, Box, TransformHandle.TopLeft, Center, (0, 0), TransformModifiers.None));
    }

    [Fact]
    public void Move_Shift_LocksTheDominantAxis()
    {
        Affine2 m = FreeTransformMath.Move(Affine2.Identity, (0, 0), (30, 10), TransformModifiers.Shift);
        Near(m.Apply(0, 0), (30, 0));
        Affine2 n = FreeTransformMath.Move(Affine2.Identity, (0, 0), (5, -40), TransformModifiers.Shift);
        Near(n.Apply(0, 0), (0, -40));
    }

    // ───────────── controller ─────────────

    private static (CpuLayerSurface Surface, LayerTransform Transform) Session(int w = 200, int h = 100)
    {
        var surface = new CpuLayerSurface(w, h);
        surface.Fill(new PixelRect(20, 10, 30, 20), new Vector4(1, 0, 0, 1));
        LayerTransform? t = LayerTransform.Begin(surface, SurfaceRowOrder.TopFirst, null);
        Assert.NotNull(t);
        return (surface, t!);
    }

    [Fact]
    public void HitTest_HandlesWinOverTheBody_AndTheRingGivesRotate()
    {
        var c = new FreeTransformController(Session().Transform);
        Assert.Equal(TransformHandle.TopLeft, c.HitTest(2, 2, 1));
        Assert.Equal(TransformHandle.BottomRight, c.HitTest(198, 99, 1));
        Assert.Equal(TransformHandle.Right, c.HitTest(199, 50, 1));
        Assert.Equal(TransformHandle.Body, c.HitTest(60, 30, 1));
        Assert.Equal(TransformHandle.Pivot, c.HitTest(100, 50, 1));
        Assert.Equal(TransformHandle.Rotate, c.HitTest(-15, -15, 1));
        Assert.Equal(TransformHandle.None, c.HitTest(-100, -100, 1));
    }

    [Fact]
    public void HitTest_HandleSizeIsConstantOnScreen()
    {
        var c = new FreeTransformController(Session().Transform);
        Assert.Equal(TransformHandle.TopLeft, c.HitTest(-3, -3, 1));      // 4.2 px from the corner at zoom 1 → inside the 7 px radius
        Assert.NotEqual(TransformHandle.TopLeft, c.HitTest(-3, -3, 4));   // 12.7 screen px at zoom 4 → outside
    }

    [Fact]
    public void SmallBoxes_HideTheSideHandles()
    {
        var (_, t) = Session(12, 12);
        var c = new FreeTransformController(t);
        Assert.DoesNotContain(TransformHandle.Top, c.VisibleHandles(1));
        Assert.Contains(TransformHandle.TopLeft, c.VisibleHandles(1));
        Assert.Contains(TransformHandle.Top, new FreeTransformController(Session().Transform).VisibleHandles(1));
    }

    [Fact]
    public void Drag_UsesTheCheapModeWhileMovingAndRestoresTheUsersModeOnRelease()
    {
        var (_, t) = Session();
        t.Mode = ResampleMode.Bilinear;
        var c = new FreeTransformController(t);
        Assert.True(c.PointerDown(60, 30, 1));
        Assert.Equal(ResampleMode.Nearest, t.Mode);
        c.PointerMove(80, 30, TransformModifiers.None);
        Assert.True(c.PointerUp());
        Assert.Equal(ResampleMode.Bilinear, t.Mode);
        Near(c.Matrix, Affine2.Translation(20, 0));
    }

    [Fact]
    public void Drag_ResultDependsOnlyOnTheLastPointerPosition()
    {
        var a = new FreeTransformController(Session().Transform);
        var b = new FreeTransformController(Session().Transform);
        a.PointerDown(198, 99, 1);
        a.PointerMove(120, 40, TransformModifiers.None);
        a.PointerMove(300, 10, TransformModifiers.None);
        a.PointerMove(250, 140, TransformModifiers.None);
        b.PointerDown(198, 99, 1);
        b.PointerMove(250, 140, TransformModifiers.None);
        Assert.Equal(b.Matrix, a.Matrix);
    }

    [Fact]
    public void PivotDrag_ChangesOnlyThePivot_AndLaterRotationUsesIt()
    {
        var c = new FreeTransformController(Session().Transform);
        Assert.True(c.PointerDown(100, 50, 1));
        Assert.Equal(TransformHandle.Pivot, c.ActiveHandle);
        c.PointerMove(0, 0, TransformModifiers.None);
        c.PointerUp();
        Assert.Equal(Affine2.Identity, c.Matrix);
        Near(c.Pivot, (0, 0));

        Assert.True(c.PointerDown(-15, -15, 1));
        Assert.Equal(TransformHandle.Rotate, c.ActiveHandle);
        c.PointerMove(15, -15, TransformModifiers.None);   // from -135° to -45° around (0,0): +90°
        c.PointerUp();
        Near(c.Matrix.Apply(0, 0), (0, 0));
        Near(c.Matrix.Apply(200, 0), (0, 200));
    }

    [Fact]
    public void CtrlOnASideHandle_Skews_WithoutCtrl_Scales()
    {
        var c = new FreeTransformController(Session().Transform);
        c.PointerDown(100, 1, 1);                    // Top handle
        c.PointerMove(130, 1, TransformModifiers.Ctrl);
        c.PointerUp();
        Assert.NotEqual(0.0, c.Matrix.C);
        Assert.Equal(1.0, c.Matrix.A, 9);

        var d = new FreeTransformController(Session().Transform);
        d.PointerDown(199, 50, 1);                   // Right handle
        d.PointerMove(400, 50, TransformModifiers.None);
        d.PointerUp();
        Assert.Equal(2.0, d.Matrix.A, 9);
    }

    [Fact]
    public void CancelDrag_RestoresTheStateAtTheStartAndRecordsNothing()
    {
        var c = new FreeTransformController(Session().Transform);
        c.PointerDown(60, 30, 1);
        c.PointerMove(90, 70, TransformModifiers.None);
        c.CancelDrag();
        Assert.Equal(Affine2.Identity, c.Matrix);
        Assert.False(c.CanUndoStep);
        Assert.False(c.IsDragging);
    }

    [Fact]
    public void Steps_UndoRedo_AndANewActionClearsRedo()
    {
        var c = new FreeTransformController(Session().Transform);
        c.PointerDown(60, 30, 1);
        c.PointerMove(80, 30, TransformModifiers.None);
        c.PointerUp();
        c.Flip(horizontal: true);
        Affine2 afterFlip = c.Matrix;

        Assert.True(c.UndoStep());
        Near(c.Matrix, Affine2.Translation(20, 0));
        Assert.True(c.RedoStep());
        Assert.Equal(afterFlip, c.Matrix);

        Assert.True(c.UndoStep());
        c.Flip(horizontal: false);
        Assert.False(c.CanRedoStep);
        Assert.True(c.UndoStep());
        Assert.True(c.UndoStep());
        Assert.False(c.UndoStep());
        Assert.Equal(Affine2.Identity, c.Matrix);
    }

    [Fact]
    public void Flip_Twice_IsTheIdentity_AndKeepsThePivotOnTheCanvas()
    {
        var c = new FreeTransformController(Session().Transform);
        c.PointerDown(60, 30, 1);
        c.PointerMove(75, 50, TransformModifiers.None);
        c.PointerUp();
        (double X, double Y) pivot = c.PivotCanvas;
        Affine2 before = c.Matrix;

        c.Flip(horizontal: true);
        Near(c.PivotCanvas, pivot);
        Assert.True(c.Matrix.Determinant < 0);
        c.Flip(horizontal: true);
        Near(c.Matrix, before);
    }

    [Fact]
    public void SetParts_KeepsThePivotInPlace_AndReadsBackWhatWasSet()
    {
        var c = new FreeTransformController(Session().Transform);
        (double X, double Y) pivot = c.PivotCanvas;
        Assert.True(c.SetParts(new AffineParts(2, 0.5, 30, 0.2)));
        Near(c.PivotCanvas, pivot);
        Assert.True(c.TryGetParts(out AffineParts p));
        Assert.Equal(2.0, p.ScaleX, 9);
        Assert.Equal(0.5, p.ScaleY, 9);
        Assert.Equal(30.0, p.RotationDegrees, 9);
        Assert.Equal(0.2, p.Shear, 9);
        Assert.False(c.SetParts(new AffineParts(0, 1, 0, 0)));
    }

    [Fact]
    public void MovePivotTo_PutsThePivotWhereTheFieldSays()
    {
        var c = new FreeTransformController(Session().Transform);
        c.MovePivotTo(50, 70);
        Near(c.PivotCanvas, (50, 70));
    }

    [Fact]
    public void Commit_WritesOnce_IsOneUndoStep_AndUndoRestoresThePixels()
    {
        var (surface, t) = Session();
        var history = new UndoStack();
        var c = new FreeTransformController(t);
        c.PointerDown(60, 30, 1);                        // inside the box, away from every handle
        c.PointerMove(60, 30 + 5, TransformModifiers.None);
        c.PointerMove(100, 30, TransformModifiers.None); // final: +40 px in x
        c.PointerUp();

        Assert.True(c.Commit(history));
        Assert.Equal(1, history.UndoCount);
        Assert.True(surface.Pixel(70, 15).W > 0.99f);
        Assert.Equal(0f, surface.Pixel(30, 15).W);

        history.Undo();
        Assert.True(surface.Pixel(30, 15).W > 0.99f);
        Assert.Equal(0f, surface.Pixel(70, 15).W);
    }

    [Fact]
    public void Cancel_LeavesTheLayerUntouched_AndPushesNoHistory()
    {
        var (surface, t) = Session();
        var history = new UndoStack();
        var c = new FreeTransformController(t);
        c.PointerDown(60, 30, 1);
        c.PointerMove(100, 30, TransformModifiers.None);
        c.PointerUp();
        c.Cancel();

        Assert.Equal(0, history.UndoCount);
        Assert.Equal(Affine2.Identity, c.Matrix);
        Assert.True(surface.Pixel(30, 15).W > 0.99f);
        Assert.False(c.Commit(history));
    }
}

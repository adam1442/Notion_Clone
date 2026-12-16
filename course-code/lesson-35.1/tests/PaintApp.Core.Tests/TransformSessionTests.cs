using System.Globalization;
using System.Numerics;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;
using PaintApp.Core.Transforms;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 32b: Ctrl+T as the window drives it. No window needed: the session returns rectangles and numbers, never touches WPF.</summary>
public class TransformSessionTests
{
    private const int W = 200, H = 120;
    private static readonly PixelRect Whole = new(0, 0, W, H);
    private static readonly Vector4 Red = new(1f, 0f, 0f, 1f);

    private static CpuLayerSurface Surface(PixelRect? red = null)
    {
        var surface = new CpuLayerSurface(W, H);
        surface.Fill(red ?? new PixelRect(60, 40, 40, 40), Red);
        return surface;
    }

    private static TransformSession Begin(CpuLayerSurface surface, SelectionMask? selection = null, ResampleMode mode = ResampleMode.Bilinear) =>
        TransformSession.Begin(surface, SurfaceRowOrder.TopFirst, selection, mode)!;

    private static byte[] Bytes(CpuLayerSurface s) => s.ReadPixels(Whole);

    private static int MaxDifference(byte[] a, byte[] b)
    {
        Assert.Equal(a.Length, b.Length);
        int max = 0;
        for (int i = 0; i < a.Length; i++) max = Math.Max(max, Math.Abs(a[i] - b[i]));
        return max;
    }

    private static void Drag(TransformSession session, (double X, double Y) from, (double X, double Y) to)
    {
        Assert.True(session.PointerDown(from.X, from.Y, 1));
        session.PointerMove(to.X, to.Y, TransformModifiers.None);
        session.PointerUp();
    }

    // ───────────── preview and cancel ─────────────

    [Fact]
    public void Begin_OnAnEmptySelection_ReturnsNull()
    {
        Assert.Null(TransformSession.Begin(Surface(), SurfaceRowOrder.TopFirst, SelectionMask.Empty(W, H)));
    }

    [Fact]
    public void DraggingTheBody_MovesThePixelsOnTheLayerAtOnce()
    {
        CpuLayerSurface surface = Surface();
        TransformSession session = Begin(surface);
        Assert.True(session.PointerDown(80, 50, 1));                  // inside the box (58..102 × 38..82), away from every handle
        PixelRect dirty = session.PointerMove(100, 50, TransformModifiers.None);   // +20 px

        Assert.False(dirty.IsEmpty);
        Assert.Equal(0f, surface.Pixel(65, 60).W);                    // the hole where the pixels were lifted
        Assert.Equal(1f, surface.Pixel(105, 60).W);                   // …and where they are now (60..100 → 80..120)
    }

    [Fact]
    public void MovingTwiceInOneDrag_LeavesNoGhost_AndEqualsOneDirectMove()
    {
        CpuLayerSurface twice = Surface(), once = Surface();
        TransformSession a = Begin(twice), b = Begin(once);

        Assert.True(a.PointerDown(80, 50, 1));
        a.PointerMove(90, 50, TransformModifiers.None);
        a.PointerMove(110, 50, TransformModifiers.None);              // +30 in the end
        a.PointerUp();
        Drag(b, (80, 50), (110, 50));

        Assert.Equal(Bytes(once), Bytes(twice));
    }

    [Fact]
    public void Cancel_PutsTheOriginalBackByteForByte()
    {
        CpuLayerSurface surface = Surface();
        byte[] original = Bytes(surface);
        TransformSession session = Begin(surface);
        Drag(session, (80, 50), (110, 40));
        Assert.NotEqual(original, Bytes(surface));

        PixelRect dirty = session.Cancel();

        Assert.Equal(original, Bytes(surface));
        Assert.False(dirty.IsEmpty);
        Assert.False(session.IsOpen);
    }

    [Fact]
    public void EscapeDuringADrag_GoesBackToTheStartOfTheDrag_AndTheSessionStaysOpen()
    {
        CpuLayerSurface surface = Surface();
        byte[] original = Bytes(surface);
        TransformSession session = Begin(surface);
        Assert.True(session.PointerDown(80, 50, 1));
        session.PointerMove(120, 50, TransformModifiers.None);
        session.CancelDrag();

        Assert.Equal(original, Bytes(surface));
        Assert.True(session.IsOpen);
        Assert.False(session.HasChanged);
    }

    [Fact]
    public void ReleasingTheButton_RendersWithTheUsersModeInsteadOfNearest()
    {
        CpuLayerSurface surface = Surface(), reference = Surface();
        TransformSession session = Begin(surface);
        Assert.True(session.PointerDown(102, 82, 1));                 // the bottom-right corner handle of the content box (red 60..100 + 2 px margin)
        session.PointerMove(160, 120, TransformModifiers.None);
        byte[] duringDrag = Bytes(surface);
        session.PointerUp();
        byte[] afterRelease = Bytes(surface);

        LayerTransform direct = LayerTransform.Begin(reference, SurfaceRowOrder.TopFirst, null, session.SourceRect)!;   // the same lifted rectangle: bit-for-bit comparable
        direct.Mode = ResampleMode.Bilinear;
        direct.Matrix = session.Controller.Matrix;
        direct.Commit(new UndoStack());

        Assert.NotEqual(duringDrag, afterRelease);                    // Nearest while dragging, Bilinear after
        Assert.Equal(Bytes(reference), afterRelease);
    }

    // ───────────── commit ─────────────

    [Fact]
    public void Commit_IsOneUndoStep_AndUndoRestoresTheOriginal()
    {
        CpuLayerSurface surface = Surface();
        byte[] original = Bytes(surface);
        var history = new UndoStack();
        TransformSession session = Begin(surface);
        Drag(session, (80, 50), (110, 50));
        Drag(session, (110, 50), (110, 30));                           // two drags, still ONE step in the document history

        Assert.True(session.Commit(history, null, out PixelRect dirty));
        byte[] committed = Bytes(surface);
        Assert.False(dirty.IsEmpty);
        Assert.NotEqual(original, committed);

        Assert.True(history.Undo());
        Assert.Equal(original, Bytes(surface));
        Assert.False(history.Undo());                                 // nothing else was pushed
        Assert.True(history.Redo());
        Assert.Equal(committed, Bytes(surface));
    }

    [Fact]
    public void Commit_GivesTheSamePixelsAsTheLessonTwentyOnePlainTransform()
    {
        CpuLayerSurface surface = Surface(), reference = Surface();
        TransformSession session = Begin(surface);
        Assert.True(session.TrySetParts(new AffineParts(1.5, 1.5, 20, 0), out _));
        Affine2 matrix = session.Controller.Matrix;

        Assert.True(session.Commit(new UndoStack(), null, out _));

        LayerTransform direct = LayerTransform.Begin(reference, SurfaceRowOrder.TopFirst, null)!;
        direct.Matrix = matrix;
        Assert.True(direct.Commit(new UndoStack(), null, "Free Transform"));
        Assert.Equal(Bytes(reference), Bytes(surface));
    }

    [Fact]
    public void Commit_OfTheIdentity_WritesNothingAndPushesNothing_ButClosesTheSession()
    {
        CpuLayerSurface surface = Surface();
        byte[] original = Bytes(surface);
        var history = new UndoStack();
        TransformSession session = Begin(surface);

        Assert.False(session.Commit(history, null, out PixelRect dirty));

        Assert.True(dirty.IsEmpty);
        Assert.False(history.CanUndo);
        Assert.Equal(original, Bytes(surface));
        Assert.False(session.IsOpen);
    }

    [Fact]
    public void Commit_WithASelection_TouchesOnlyTheSelection_AndMovesTheSelectionToo()
    {
        CpuLayerSurface surface = Surface(new PixelRect(60, 40, 40, 40));
        surface.Fill(new PixelRect(5, 5, 20, 20), new Vector4(0, 0, 1, 1));       // blue, outside the selection
        byte[] blueBefore = surface.ReadPixels(new PixelRect(5, 5, 20, 20));
        var history = new UndoStack();
        var state = new SelectionState(W, H, history);
        state.Apply(SelectionShapes.Rectangle(W, H, 50, 30, 110, 90), SelectionOp.Replace);

        TransformSession session = Begin(surface, state.Current);
        Assert.Equal(new PixelRect(50, 30, 60, 60), session.SourceRect);
        Drag(session, (60, 45), (60, 65));                            // body of the selection box (the pivot is at its center, 80,60): down by 20
        Assert.True(session.Commit(history, state, out _));

        Assert.Equal(blueBefore, surface.ReadPixels(new PixelRect(5, 5, 20, 20)));
        Assert.Equal(1f, surface.Pixel(80, 80).W);                    // the red square (60..100 × 40..80) is now at y 60..100
        Assert.Equal(0f, surface.Pixel(80, 45).W);
        Assert.Equal(new PixelRect(50, 50, 60, 60), state.Current!.Bounds);
    }

    [Fact]
    public void AfterCommitOrCancel_EveryOperationIsHarmless()
    {
        TransformSession session = Begin(Surface());
        session.Cancel();

        Assert.False(session.PointerDown(80, 50, 1));
        Assert.True(session.PointerMove(50, 100, TransformModifiers.None).IsEmpty);
        Assert.True(session.Nudge(1, 0).IsEmpty);
        Assert.True(session.Flip(true).IsEmpty);
        Assert.True(session.UndoStep().IsEmpty);
        Assert.True(session.Cancel().IsEmpty);
        Assert.False(session.Commit(new UndoStack(), null, out _));
        Assert.Equal(TransformCursor.Arrow, session.CursorAt(80, 50, 1));
    }

    // ───────────── the box is the drawing ─────────────

    [Fact]
    public void WithoutASelection_TheBoxIsTheDrawing_NotTheCanvas()
    {
        TransformSession session = Begin(Surface());                  // red square 60..100 × 40..80
        Assert.Equal(new PixelRect(58, 38, 44, 44), session.SourceRect);   // + 2 px transparent margin
    }

    [Fact]
    public void ALayerWithoutPixels_HasNothingToTransform()
    {
        Assert.Null(TransformSession.Begin(new CpuLayerSurface(W, H), SurfaceRowOrder.TopFirst, null));
    }

    [Fact]
    public void ContentBounds_FindsSparsePixels_InAnyBand_AndForBothRowOrders()
    {
        var surface = new CpuLayerSurface(300, 500);
        surface.Fill(new PixelRect(7, 3, 1, 1), Red);
        surface.Fill(new PixelRect(290, 499, 1, 1), Red);             // the last row lives in the last (partial) band
        Assert.Equal(new PixelRect(7, 3, 284, 497), ContentBounds.Of(surface, SurfaceRowOrder.TopFirst));
        Assert.True(ContentBounds.Of(new CpuLayerSurface(10, 10), SurfaceRowOrder.TopFirst).IsEmpty);
    }

    [Fact]
    public void LiftingTheDrawing_GivesThePixelsOfLiftingTheWholeCanvas_WithinOneLevel()
    {
        foreach (ResampleMode mode in Enum.GetValues<ResampleMode>())
        {
            CpuLayerSurface small = Surface(), whole = Surface();
            TransformSession session = Begin(small, null, mode);
            session.TrySetParts(new AffineParts(1.37, 0.81, 23, 0.1), out _);
            Affine2 matrix = session.Controller.Matrix;
            session.Commit(new UndoStack(), null, out _);

            LayerTransform direct = LayerTransform.Begin(whole, SurfaceRowOrder.TopFirst, null)!;   // the lesson-21b way: the box is the canvas
            direct.Mode = mode;
            direct.Matrix = matrix;
            direct.Commit(new UndoStack());
            // Not bit-for-bit: the sampling coordinates start at a different origin (58 vs 0), so a pixel whose source position lands exactly
            // on a rounding boundary can differ by ONE level. Anything more would be a real bug.
            Assert.True(MaxDifference(Bytes(whole), Bytes(small)) <= 1, $"{mode}: differs by more than one level");
        }
    }

    // ───────────── commands without a pointer ─────────────

    [Fact]
    public void Nudge_PlainIsOnePixel_ShiftIsTen_AndEachIsAStepOfTheSession()
    {
        CpuLayerSurface surface = Surface();
        byte[] original = Bytes(surface);
        TransformSession session = Begin(surface);

        session.Nudge(1, 0);
        session.Nudge(0, 10);
        Assert.Equal(1.0, session.Controller.Matrix.E, 9);
        Assert.Equal(10.0, session.Controller.Matrix.F, 9);

        session.UndoStep();
        session.UndoStep();
        Assert.Equal(original, Bytes(surface));                       // the layer shows the original again, not a half-way state
        session.RedoStep();
        Assert.Equal(1.0, session.Controller.Matrix.E, 9);
    }

    [Fact]
    public void FlipHorizontal_MirrorsAroundTheCenterOfTheBox()
    {
        CpuLayerSurface surface = new(W, H);
        surface.Fill(new PixelRect(10, 40, 10, 40), Red);             // red on the left, blue on the right: a symmetric picture would hide a flip
        surface.Fill(new PixelRect(40, 40, 10, 40), new Vector4(0, 0, 1, 1));
        TransformSession session = Begin(surface);
        Assert.Equal(new PixelRect(8, 38, 44, 44), session.SourceRect);

        session.Flip(true);                                           // x → 60 − x around the center of the drawing (30)

        Assert.Equal(1f, surface.Pixel(15, 60).Z);                    // blue is on the left now
        Assert.Equal(1f, surface.Pixel(45, 60).X);                    // red on the right
    }

    [Fact]
    public void TrySetParts_RejectsACollapsedScale_WithoutChangingAnything()
    {
        CpuLayerSurface surface = Surface();
        byte[] original = Bytes(surface);
        TransformSession session = Begin(surface);

        Assert.False(session.TrySetParts(new AffineParts(0, 1, 0, 0), out PixelRect dirty));

        Assert.True(dirty.IsEmpty);
        Assert.False(session.HasChanged);
        Assert.Equal(original, Bytes(surface));
    }

    [Fact]
    public void SetMode_ChangesTheQualityUsedAfterTheDrag()
    {
        TransformSession session = Begin(Surface());
        session.SetMode(ResampleMode.Nearest);
        Assert.Equal(ResampleMode.Nearest, session.Controller.FinalMode);
    }

    // ───────────── what the window draws ─────────────

    [Fact]
    public void Overlay_HasFourCornersAndEightHandles_AndTheSideHandlesHideOnATinyBox()
    {
        TransformOverlay big = Begin(Surface()).Overlay(1);
        Assert.Equal(4, big.Quad.Count);
        Assert.Equal(8, big.Handles.Count);
        Assert.Equal((80.0, 60.0), big.Pivot);                        // the center of the drawing (58..102 × 38..82)

        var state = new SelectionState(W, H, new UndoStack());
        state.Apply(SelectionShapes.Rectangle(W, H, 10, 10, 20, 20), SelectionOp.Replace);   // 10 × 10: shorter than three handles
        TransformOverlay tiny = Begin(Surface(new PixelRect(10, 10, 10, 10)), state.Current).Overlay(1);
        Assert.Equal(4, tiny.Handles.Count);
    }

    [Theory]
    [InlineData(TransformHandle.TopLeft, TransformCursor.ResizeNorthwestSoutheast)]
    [InlineData(TransformHandle.BottomRight, TransformCursor.ResizeNorthwestSoutheast)]
    [InlineData(TransformHandle.TopRight, TransformCursor.ResizeNortheastSouthwest)]
    [InlineData(TransformHandle.Top, TransformCursor.ResizeNorthSouth)]
    [InlineData(TransformHandle.Left, TransformCursor.ResizeEastWest)]
    [InlineData(TransformHandle.Body, TransformCursor.Move)]
    [InlineData(TransformHandle.Rotate, TransformCursor.Rotate)]
    [InlineData(TransformHandle.None, TransformCursor.Arrow)]
    public void Cursor_OfAnUnrotatedBox(TransformHandle handle, TransformCursor expected) =>
        Assert.Equal(expected, TransformCursors.For(handle, Affine2.Identity));

    [Theory]
    [InlineData(90, TransformHandle.Top, TransformCursor.ResizeEastWest)]
    [InlineData(-90, TransformHandle.Top, TransformCursor.ResizeEastWest)]
    [InlineData(90, TransformHandle.TopLeft, TransformCursor.ResizeNortheastSouthwest)]
    [InlineData(45, TransformHandle.Top, TransformCursor.ResizeNortheastSouthwest)]
    [InlineData(180, TransformHandle.Top, TransformCursor.ResizeNorthSouth)]
    public void Cursor_FollowsTheRotationOfTheBox(double degrees, TransformHandle handle, TransformCursor expected) =>
        Assert.Equal(expected, TransformCursors.For(handle, Affine2.Rotation(degrees)));

    [Fact]
    public void CursorAt_ReadsTheHandleUnderThePointer()
    {
        TransformSession session = Begin(Surface());
        Assert.Equal(TransformCursor.ResizeNorthwestSoutheast, session.CursorAt(58, 38, 1));
        Assert.Equal(TransformCursor.Pivot, session.CursorAt(80, 60, 1));
        Assert.Equal(TransformCursor.Move, session.CursorAt(80, 50, 1));
        Assert.Equal(TransformCursor.Rotate, session.CursorAt(40, 20, 1));
    }

    [Fact]
    public void Describe_ShowsScaleAngleSkewAndPosition()
    {
        TransformSession session = Begin(Surface());
        Assert.Equal("W 100%  H 100%  ∠ 0°  skew 0°  at 80, 60", session.Describe());
        session.TrySetParts(new AffineParts(1.2, 0.8, 15, 0), out _);
        Assert.Equal("W 120%  H 80%  ∠ 15°  skew 0°  at 80, 60", session.Describe());
    }

    // ───────────── the text boxes ─────────────

    [Fact]
    public void Fields_ParseThePercentAndDegreeSigns_AndRoundTripThroughTheParts()
    {
        Assert.True(TransformFields.TryParse("120%", "80", "15°", "10", out AffineParts p));
        Assert.Equal(1.2, p.ScaleX, 9);
        Assert.Equal(0.8, p.ScaleY, 9);
        Assert.Equal(15.0, p.RotationDegrees, 9);
        Assert.Equal(10.0, TransformFields.SkewDegrees(p), 9);
    }

    [Theory]
    [InlineData("abc", "100", "0", "0")]
    [InlineData("100", "", "0", "0")]
    [InlineData("0", "100", "0", "0")]
    [InlineData("0.05", "100", "0", "0")]
    [InlineData("1e9", "100", "0", "0")]
    [InlineData("100", "100", "0", "90")]
    [InlineData("100", "100", "NaN", "0")]
    public void Fields_RejectWhatCannotBeApplied(string w, string h, string angle, string skew) =>
        Assert.False(TransformFields.TryParse(w, h, angle, skew, out _));

    [Fact]
    public void Fields_ANegativeWidthIsAHalfTurnAndAMirror_SoScaleXStaysPositive()
    {
        Assert.True(TransformFields.TryParse("-100", "100", "0", "0", out AffineParts p));
        Assert.Equal(1.0, p.ScaleX, 9);
        Assert.Equal(-1.0, p.ScaleY, 9);
        Assert.Equal(180.0, p.RotationDegrees, 9);
    }

    [Fact]
    public void Fields_UseTheInvariantCulture_WhateverTheMachineIs()
    {
        CultureInfo old = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new CultureInfo("de-DE");
            Assert.True(TransformFields.TryNumber("1.5", out double v));
            Assert.Equal(1.5, v);
            Assert.Equal("1.5", TransformFields.Degrees(1.5));
            Assert.False(TransformFields.TryNumber("1,5x", out _));
        }
        finally { CultureInfo.CurrentCulture = old; }
    }

    [Fact]
    public void Fields_DegreesAreFoldedIntoMinus180To180()
    {
        Assert.Equal(-170.0, TransformFields.NormalizeDegrees(190), 9);
        Assert.Equal(180.0, TransformFields.NormalizeDegrees(-180), 9);
        Assert.Equal(0.0, TransformFields.NormalizeDegrees(720), 9);
    }
}

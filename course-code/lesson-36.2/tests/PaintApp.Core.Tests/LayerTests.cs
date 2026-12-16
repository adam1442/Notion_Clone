using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Tests;

public class LayerTests
{
    private const int W = 120;
    private const int H = 60;
    private static readonly PixelRect All = new(0, 0, W, H);

    private static (LayerEditor Editor, UndoStack History, LayerStack Stack) NewDocument()
    {
        var stack = new LayerStack();
        var history = new UndoStack();
        var editor = new LayerEditor(stack, history, new CpuLayerSurfaceFactory(), new CanvasSize(W, H));
        editor.AddLayer("Background");
        return (editor, history, stack);
    }

    private static CpuLayerSurface Px(Layer layer) => (CpuLayerSurface)layer.Surface;

    private static BrushSettings Brush(Vector4? color = null, BrushMode mode = BrushMode.Paint) =>
        new() { Diameter = 12, Hardness = 1f, PressureControlsSize = false, Color = color ?? new Vector4(1f, 0f, 0f, 1f), Mode = mode };

    /// <summary>A horizontal stroke with a fixed seed. Returns the raster and the rectangle the dabs may have touched.</summary>
    private static (CpuStrokeRaster Raster, PixelRect Dirty) Stroke(BrushSettings brush, float y = 30f, ulong seed = 7)
    {
        var dabs = new List<Dab>();
        var session = new StrokeSession();
        session.Begin(new StrokePoint(new Vector2(15, y), 1f), brush, dabs, seed);
        for (float x = 19; x <= 100; x += 4) session.Extend(new StrokePoint(new Vector2(x, y), 1f), brush, dabs);
        session.End(brush, dabs);

        var raster = new CpuStrokeRaster(W, H);
        raster.Draw(brush, dabs);
        PixelRect dirty = PixelRect.Empty;
        foreach (Dab dab in dabs) dirty = dirty.Union(dab.Bounds);
        return (raster, dirty);
    }

    private static bool IsBlank(Layer layer) => Px(layer).ReadPixels(All).All(b => b == 0);

    private static void AssertNear(Vector4 expected, Vector4 actual, float tolerance = 0.01f)
    {
        Assert.True(Vector4.Abs(expected - actual).Length() <= tolerance * 2, $"expected {expected}, got {actual}");
    }

    // ---------- compositing ----------

    [Fact]
    public void Compositor_NormalOver_HasKnownValues()
    {
        var (editor, _, stack) = NewDocument();
        Px(stack[0]).Fill(All, new Vector4(1f, 0f, 0f, 1f));            // opaque red
        Layer top = editor.AddLayer();
        Px(top).Fill(All, new Vector4(0f, 0f, 1f, 0.5f));               // 50% blue (straight)

        Vector4 p = LayerCompositor.FlattenPixel(stack.Layers, 5, 5);
        AssertNear(new Vector4(0.5f, 0f, 0.5f, 1f), p);                 // blue*0.5 + red*(1-0.5)
    }

    [Fact]
    public void Compositor_LayerOpacity_ScalesColorAndAlpha()
    {
        var (editor, _, stack) = NewDocument();
        Px(stack[0]).Fill(All, new Vector4(1f, 1f, 1f, 1f));
        Layer top = editor.AddLayer();
        Px(top).Fill(All, new Vector4(0f, 1f, 0f, 1f));
        editor.SetOpacity(top, 0.25f);

        AssertNear(new Vector4(0.75f, 1f, 0.75f, 1f), LayerCompositor.FlattenPixel(stack.Layers, 0, 0));
    }

    [Fact]
    public void Compositor_SkipsHiddenAndZeroOpacity_AndOrderMatters()
    {
        var (editor, _, stack) = NewDocument();
        Layer a = stack[0];
        Px(a).Fill(All, new Vector4(1f, 0f, 0f, 1f));
        Layer b = editor.AddLayer();
        Px(b).Fill(All, new Vector4(0f, 0f, 1f, 1f));

        AssertNear(new Vector4(0f, 0f, 1f, 1f), LayerCompositor.FlattenPixel(stack.Layers, 1, 1));   // blue on top

        editor.SetVisible(b, false);
        AssertNear(new Vector4(1f, 0f, 0f, 1f), LayerCompositor.FlattenPixel(stack.Layers, 1, 1));
        editor.SetVisible(b, true);
        editor.SetOpacity(b, 0f);
        AssertNear(new Vector4(1f, 0f, 0f, 1f), LayerCompositor.FlattenPixel(stack.Layers, 1, 1));

        editor.SetOpacity(b, 1f);
        editor.MoveDown(b);                                                                              // now red is on top
        AssertNear(new Vector4(1f, 0f, 0f, 1f), LayerCompositor.FlattenPixel(stack.Layers, 1, 1));
    }

    [Fact]
    public void Compositor_ToRgba_BlendsOverPaper()
    {
        var (_, _, stack) = NewDocument();
        Px(stack[0]).Fill(new PixelRect(0, 0, 10, 10), new Vector4(0f, 0f, 0f, 0.5f));

        byte[] rgba = LayerCompositor.ToRgba(stack.Layers, new PixelRect(0, 0, 12, 1), Vector3.One);
        Assert.InRange(rgba[0], 127, 128);                // half black over white
        Assert.Equal(255, rgba[11 * 4]);                  // outside the fill: paper
        Assert.Equal(255, rgba[3]);                       // always opaque
    }

    // ---------- structure and history ----------

    [Fact]
    public void Stack_ActiveLayer_FollowsRemoval()
    {
        var (editor, _, stack) = NewDocument();
        Layer a = stack[0];
        Layer b = editor.AddLayer();
        Layer c = editor.AddLayer();
        Assert.Same(c, stack.Active);

        editor.Delete(c);
        Assert.Same(b, stack.Active);                      // the layer below becomes active
        editor.Delete(a);
        Assert.Same(b, stack.Active);                      // active layer untouched when another one is deleted
        Assert.False(editor.Delete(b));                    // the last layer cannot be deleted
        Assert.Equal(1, stack.Count);
    }

    [Fact]
    public void AddLayer_GoesAboveActive_AndUndoRestoresActive()
    {
        var (editor, history, stack) = NewDocument();
        Layer a = stack[0];
        Layer top = editor.AddLayer();
        stack.Activate(a);
        Layer middle = editor.AddLayer();                  // above A, below top

        Assert.Equal([a, middle, top], stack.Layers);
        Assert.Same(middle, stack.Active);

        history.Undo();
        Assert.Equal([a, top], stack.Layers);
        Assert.Same(a, stack.Active);
        history.Redo();
        Assert.Equal([a, middle, top], stack.Layers);
        Assert.Same(middle, stack.Active);
    }

    [Fact]
    public void Delete_Undo_BringsBackTheSameLayerWithItsPixels()
    {
        var (editor, history, stack) = NewDocument();
        Layer a = stack[0];
        Layer b = editor.AddLayer();
        Px(a).Fill(All, new Vector4(1f, 0f, 0f, 1f));
        stack.Activate(a);

        editor.Delete(a);
        Assert.Equal([b], stack.Layers);

        history.Undo();
        Assert.Equal([a, b], stack.Layers);
        Assert.Same(a, stack.Active);
        Assert.Equal(255, Px(a).ReadPixels(new PixelRect(3, 3, 1, 1))[0]);

        history.Redo();
        Assert.Equal([b], stack.Layers);
    }

    [Fact]
    public void Duplicate_CopiesPixels_ButTheTwoAreIndependent()
    {
        var (editor, history, stack) = NewDocument();
        Px(stack[0]).Fill(All, new Vector4(0f, 1f, 0f, 1f));
        Layer copy = editor.Duplicate(stack[0]);

        Assert.Equal(2, stack.Count);
        Assert.Same(copy, stack.Active);
        Assert.Equal(Px(stack[0]).ReadPixels(All), Px(copy).ReadPixels(All));

        Px(copy).Fill(All, new Vector4(0f, 0f, 0f, 0f));
        Assert.Equal(255, Px(stack[0]).ReadPixels(new PixelRect(0, 0, 1, 1))[1]);

        history.Undo();
        Assert.Equal(1, stack.Count);
    }

    [Fact]
    public void Properties_AreUndoable_AndEqualValuesMakeNoHistoryStep()
    {
        var (editor, history, stack) = NewDocument();
        Layer a = stack[0];
        int steps = history.UndoCount;

        Assert.False(editor.SetOpacity(a, 1f));
        Assert.Equal(steps, history.UndoCount);

        Assert.True(editor.SetOpacity(a, 0.4f));
        Assert.True(editor.Rename(a, "Sketch"));
        Assert.True(editor.SetLocked(a, true));

        history.Undo(); history.Undo(); history.Undo();
        Assert.Equal(1f, a.Opacity);
        Assert.Equal("Background", a.Name);
        Assert.False(a.Locked);

        history.Redo();
        Assert.Equal(0.4f, a.Opacity);
    }

    [Fact]
    public void MoveUpDown_ChangesOrder_AndUndoRestoresIt()
    {
        var (editor, history, stack) = NewDocument();
        Layer a = stack[0];
        Layer b = editor.AddLayer();
        Layer c = editor.AddLayer();

        Assert.True(editor.MoveDown(c));
        Assert.Equal([a, c, b], stack.Layers);
        Assert.False(editor.MoveUp(b));                    // already on top
        history.Undo();
        Assert.Equal([a, b, c], stack.Layers);
    }

    // ---------- painting on layers ----------

    [Fact]
    public void Stroke_AffectsOnlyTheActiveLayer_AndUndoRestoresIt()
    {
        var (editor, history, stack) = NewDocument();
        Layer a = stack[0];
        Layer b = editor.AddLayer();
        stack.Activate(a);

        BrushSettings brush = Brush();
        var (raster, dirty) = Stroke(brush);
        StrokeCommit commit = LayerPainter.Commit(stack.Active, raster, brush, dirty);

        Assert.Equal(StrokeCommitStatus.Committed, commit.Status);
        history.Push(commit.Command!);
        Assert.False(IsBlank(a));
        Assert.True(IsBlank(b));

        history.Undo();
        Assert.True(IsBlank(a));
        history.Redo();
        Assert.False(IsBlank(a));
    }

    [Fact]
    public void Stroke_History_IsBoundToTheLayer_NotToTheCanvas()
    {
        // paint on A, delete A, bring A back, undo the stroke: the stroke must disappear from A (not from another layer)
        var (editor, history, stack) = NewDocument();
        Layer a = stack[0];
        Layer b = editor.AddLayer();
        stack.Activate(a);

        BrushSettings brush = Brush();
        var (raster, dirty) = Stroke(brush);
        history.Push(LayerPainter.Commit(a, raster, brush, dirty).Command!);
        editor.Delete(a);

        history.Undo();                                    // A returns
        Assert.Equal([a, b], stack.Layers);
        history.Undo();                                    // stroke removed from A
        Assert.True(IsBlank(a));
        Assert.True(IsBlank(b));
    }

    [Fact]
    public void Erase_RemovesPaintOnlyFromTheActiveLayer()
    {
        var (editor, _, stack) = NewDocument();
        Layer a = stack[0];
        Layer b = editor.AddLayer();
        Px(a).Fill(All, new Vector4(0f, 0f, 1f, 1f));
        Px(b).Fill(All, new Vector4(0f, 0f, 1f, 1f));

        BrushSettings eraser = Brush(mode: BrushMode.Erase);
        var (raster, dirty) = Stroke(eraser);
        Assert.Equal(StrokeCommitStatus.Committed, LayerPainter.Commit(b, raster, eraser, dirty).Status);

        Assert.Equal(0, Px(b).ReadPixels(new PixelRect(60, 30, 1, 1))[3]);      // erased on the active layer
        Assert.Equal(255, Px(a).ReadPixels(new PixelRect(60, 30, 1, 1))[3]);    // the other layer is intact
    }

    [Fact]
    public void LockedOrHiddenLayer_RefusesPainting_AndNothingChanges()
    {
        var (editor, history, stack) = NewDocument();
        Layer a = stack[0];
        BrushSettings brush = Brush();
        var (raster, dirty) = Stroke(brush);

        editor.SetLocked(a, true);
        Assert.Equal(StrokeCommitStatus.LayerLocked, LayerPainter.Commit(a, raster, brush, dirty).Status);
        editor.SetLocked(a, false);
        editor.SetVisible(a, false);
        Assert.Equal(StrokeCommitStatus.LayerHidden, LayerPainter.Commit(a, raster, brush, dirty).Status);
        Assert.Equal(StrokeCommitStatus.NoLayer, LayerPainter.Commit(null, raster, brush, dirty).Status);
        Assert.True(IsBlank(a));
        Assert.True(history.CanUndo);                      // only the lock/visibility steps are in history, no stroke
    }

    [Fact]
    public void SameSeed_GivesIdenticalPixelsOnAnyLayer()
    {
        var (editor, _, stack) = NewDocument();
        Layer b = editor.AddLayer();

        BrushSettings brush = Brush();
        brush.Get<Brushes.Dynamics.Scattering>().Enabled = true;
        brush.Get<Brushes.Dynamics.Scattering>().Scatter = 0.6f;
        brush.Get<Brushes.Dynamics.ShapeDynamics>().Enabled = true;
        brush.Get<Brushes.Dynamics.ShapeDynamics>().Angle.Jitter = 0.8f;

        var (r1, d1) = Stroke(brush, seed: 99);
        var (r2, d2) = Stroke(brush, seed: 99);
        LayerPainter.Commit(stack[0], r1, brush, d1);
        LayerPainter.Commit(b, r2, brush, d2);

        Assert.Equal(Px(stack[0]).ReadPixels(All), Px(b).ReadPixels(All));
        Assert.False(IsBlank(b));
    }

    [Fact]
    public void SingleLayer_MatchesTheOldReferenceRaster()
    {
        // the new layer path and the old "stroke over paper" path must agree (1 level of rounding per step)
        var (_, _, stack) = NewDocument();
        // ToRgba does not apply the brush Opacity (that happens at commit, lesson 5), so this comparison uses Opacity = 1.
        BrushSettings brush = Brush(new Vector4(0.2f, 0.5f, 0.9f, 1f));
        brush.Hardness = 0.5f;
        var (raster, dirty) = Stroke(brush);
        LayerPainter.Commit(stack[0], raster, brush, dirty);

        byte[] viaLayers = LayerCompositor.ToRgba(stack.Layers, All, Vector3.One);
        byte[] viaRaster = raster.ToRgba(Vector3.One);
        int worst = 0;
        for (int i = 0; i < viaLayers.Length; i++) worst = Math.Max(worst, Math.Abs(viaLayers[i] - viaRaster[i]));
        Assert.InRange(worst, 0, 3);
    }

    [Fact]
    public void BrushOpacity_LimitsTheLayerAlpha()
    {
        var (_, _, stack) = NewDocument();
        BrushSettings brush = Brush();
        brush.Opacity = 0.5f;
        var (raster, dirty) = Stroke(brush);
        LayerPainter.Commit(stack[0], raster, brush, dirty);

        float maxAlpha = 0f;
        for (int y = 0; y < H; y++)
        {
            for (int x = 0; x < W; x++) maxAlpha = MathF.Max(maxAlpha, Px(stack[0]).Pixel(x, y).W);
        }

        Assert.InRange(maxAlpha, 0.49f, 0.51f);
    }

    // ---------- merge down ----------

    [Fact]
    public void MergeDown_EqualsTheFlattenedPicture_WhenTheLowerLayerIsOpaque()
    {
        var (editor, history, stack) = NewDocument();
        Px(stack[0]).Fill(All, new Vector4(1f, 1f, 0.8f, 1f));
        Layer top = editor.AddLayer();
        BrushSettings brush = Brush();
        var (raster, dirty) = Stroke(brush);
        LayerPainter.Commit(top, raster, brush, dirty);
        editor.SetOpacity(top, 0.6f);

        byte[] expected = LayerCompositor.ToRgba(stack.Layers, All, Vector3.One);
        Assert.NotNull(CpuLayerMerge.MergeDown(stack, history, top));
        Assert.Equal(1, stack.Count);

        byte[] merged = LayerCompositor.ToRgba(stack.Layers, All, Vector3.One);
        int worst = 0;
        for (int i = 0; i < merged.Length; i++) worst = Math.Max(worst, Math.Abs(merged[i] - expected[i]));
        Assert.InRange(worst, 0, 2);
    }

    [Fact]
    public void MergeDown_IsOneUndoStep_AndRestoresBothLayers()
    {
        var (editor, history, stack) = NewDocument();
        Layer a = stack[0];
        Px(a).Fill(All, new Vector4(1f, 1f, 1f, 1f));
        Layer b = editor.AddLayer();
        BrushSettings brush = Brush();
        var (raster, dirty) = Stroke(brush);
        LayerPainter.Commit(b, raster, brush, dirty);

        byte[] aBefore = Px(a).ReadPixels(All);
        byte[] bBefore = Px(b).ReadPixels(All);
        CpuLayerMerge.MergeDown(stack, history, b);
        Assert.Same(a, stack.Active);
        Assert.NotEqual(aBefore, Px(a).ReadPixels(All));

        history.Undo();                                    // a single undo
        Assert.Equal([a, b], stack.Layers);
        Assert.Equal(aBefore, Px(a).ReadPixels(All));
        Assert.Equal(bBefore, Px(b).ReadPixels(All));
        Assert.Same(b, stack.Active);

        history.Redo();
        Assert.Equal([a], stack.Layers);
    }

    [Fact]
    public void MergeDown_IsRefused_OnTheBottomLayer_OrOntoALockedLayer()
    {
        var (editor, history, stack) = NewDocument();
        Layer a = stack[0];
        Layer b = editor.AddLayer();
        int steps = history.UndoCount;

        Assert.Null(CpuLayerMerge.MergeDown(stack, history, a));
        editor.SetLocked(a, true);
        Assert.Null(CpuLayerMerge.MergeDown(stack, history, b));
        Assert.Equal(2, stack.Count);
        Assert.Equal(steps + 1, history.UndoCount);        // only the lock step was added
    }
}

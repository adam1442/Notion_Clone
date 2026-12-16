using System.Numerics;
using PaintApp.Core.History;
using PaintApp.Core.Vector;
using Xunit;

namespace PaintApp.Core.Tests;

public class PenCanvasTests
{
    private static (PenCanvasController Pen, VectorSceneEditor Scene, UndoStack History) New()
    {
        var history = new UndoStack();
        var scene = new VectorSceneEditor(history);
        return (new PenCanvasController(scene), scene, history);
    }

    private static void Click(PenCanvasController pen, float x, float y, float zoom = 1f)
    {
        pen.PointerDown(new Vector2(x, y), zoom);
        pen.PointerUp();
    }

    [Fact]
    public void ThreeClicksAndFinish_AddOneEditableObject_WithOneUndoStep()
    {
        (PenCanvasController pen, VectorSceneEditor scene, UndoStack history) = New();
        Click(pen, 10, 10); Click(pen, 100, 10); Click(pen, 100, 80);
        Assert.True(pen.IsDrawing);
        Assert.Equal(0, scene.Scene.Count);                                 // nothing in the scene until Finish

        VectorObject? obj = pen.Finish(new VectorStyle());
        Assert.NotNull(obj);
        Assert.Equal(3, obj!.Anchors!.Count);
        Assert.False(obj.Anchors.Closed);
        Assert.Null(obj.Style.Fill);                                        // open path: no fill
        Assert.NotNull(obj.Style.Stroke);
        Assert.False(pen.IsDrawing);
        Assert.Equal(1, history.UndoCount);
        history.Undo();
        Assert.Equal(0, scene.Scene.Count);
        history.Redo();
        Assert.Equal(1, scene.Scene.Count);
    }

    [Fact]
    public void ClickOnFirstAnchor_Closes_AndKeepsTheFill()
    {
        (PenCanvasController pen, _, _) = New();
        Click(pen, 10, 10); Click(pen, 100, 10); Click(pen, 100, 80);
        Assert.Equal(PenResult.Closed, pen.PointerDown(new Vector2(12, 11), 1f));
        VectorObject obj = pen.Finish(new VectorStyle { Fill = new VectorColor(1, 2, 3) })!;
        Assert.True(obj.Anchors!.Closed);
        Assert.Equal(new VectorColor(1, 2, 3), obj.Style.Fill);
    }

    [Fact]
    public void CloseRadius_IsInScreenPixels_SoItFollowsTheZoom()
    {
        (PenCanvasController zoomedIn, _, _) = New();
        Click(zoomedIn, 10, 10, 4f); Click(zoomedIn, 100, 10, 4f);
        Assert.Equal(PenResult.AnchorAdded, zoomedIn.PointerDown(new Vector2(13, 10), 4f));   // 3 canvas px = 12 screen px > 8: not close

        (PenCanvasController zoomedOut, _, _) = New();
        Click(zoomedOut, 10, 10, 0.25f); Click(zoomedOut, 100, 10, 0.25f);
        Assert.Equal(PenResult.Closed, zoomedOut.PointerDown(new Vector2(30, 10), 0.25f));    // 20 canvas px = 5 screen px ≤ 8: close
    }

    [Fact]
    public void Drag_MakesASmoothAnchor_AndATinyDragStaysACorner()
    {
        (PenCanvasController pen, _, _) = New();
        pen.PointerDown(new Vector2(50, 50), 1f);
        pen.PointerDrag(new Vector2(80, 50));
        pen.PointerUp();
        Assert.Equal(AnchorKind.Smooth, pen.Current.Anchors[0].Kind);
        Assert.Equal(new Vector2(30, 0), pen.Current.Anchors[0].HandleOut);

        pen.PointerDown(new Vector2(150, 50), 1f);
        pen.PointerDrag(new Vector2(150.5f, 50));
        pen.PointerUp();
        Assert.Equal(AnchorKind.Corner, pen.Current.Anchors[1].Kind);
    }

    [Fact]
    public void FewerThanTwoAnchors_AddsNothing_AndCancelClears()
    {
        (PenCanvasController pen, VectorSceneEditor scene, UndoStack history) = New();
        Click(pen, 5, 5);
        Assert.Null(pen.Finish(new VectorStyle()));
        Assert.Equal(0, scene.Scene.Count);
        Assert.Equal(0, history.UndoCount);

        Click(pen, 5, 5); Click(pen, 9, 9);
        pen.Cancel();
        Assert.False(pen.IsDrawing);
    }

    [Fact]
    public void RemoveLastAnchor_AndPreview()
    {
        (PenCanvasController pen, _, _) = New();
        Click(pen, 10, 10); Click(pen, 50, 10); Click(pen, 50, 50);
        pen.RemoveLastAnchor();
        Assert.Equal(2, pen.Current.Count);
        VectorPath preview = pen.Preview(new Vector2(90, 90));
        Assert.Equal(PathVerb.Line, preview.Verbs[^1]);                      // the rubber band is one more straight segment
        Assert.Equal(new Vector2(90, 90), preview.Points[^1]);
        pen.RemoveLastAnchor(); pen.RemoveLastAnchor(); pen.RemoveLastAnchor();
        Assert.False(pen.IsDrawing);
    }

    [Fact]
    public void ObjectNames_AreNumbered()
    {
        (PenCanvasController pen, _, _) = New();
        Click(pen, 0, 0); Click(pen, 9, 9);
        string a = pen.Finish(new VectorStyle())!.Name;
        Click(pen, 0, 0); Click(pen, 9, 9);
        string b = pen.Finish(new VectorStyle())!.Name;
        Assert.NotEqual(a, b);
    }
}

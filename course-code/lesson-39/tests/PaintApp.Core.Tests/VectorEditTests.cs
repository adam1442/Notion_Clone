using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Vector;
using Xunit;

namespace PaintApp.Core.Tests;

public class VectorEditTests
{
    private static VectorPath Shape(ShapeKind kind, float x0, float y0, float x1, float y1) =>
        ShapeDrag.Build(kind, new Vector2(x0, y0), new Vector2(x1, y1), new ShapeOptions(), false, false)!;

    private static (VectorEditController Edit, VectorSceneEditor Scene, UndoStack History, VectorObject Obj) Rect()
    {
        var history = new UndoStack();
        var scene = new VectorSceneEditor(history);
        var obj = VectorObject.Create("rect", Shape(ShapeKind.Rectangle, 0, 0, 100, 100), new VectorStyle());
        scene.Add(obj);
        var edit = new VectorEditController(scene);
        edit.Select(obj.Id);
        return (edit, scene, history, obj);
    }

    private static void Drag(VectorEditController e, Vector2 from, Vector2 to, bool shift = false, bool alt = false, float zoom = 1f)
    {
        Assert.True(e.PointerDown(from, zoom));
        e.PointerMove(to, shift, alt);
        e.PointerUp();
    }

    private static void Near(double ex, double ey, (double X, double Y) actual)
    {
        Assert.Equal(ex, actual.X, 2);
        Assert.Equal(ey, actual.Y, 2);
    }

    private static VectorObject Now(VectorSceneEditor s, Guid id) => s.Scene.Find(id)!;

    // ----- conversion -----

    [Fact]
    public void Conversion_Rectangle_BecomesFourClosedCornerAnchors_AndRoundTrips()
    {
        VectorPath rect = Shape(ShapeKind.Rectangle, 0, 0, 100, 50);
        AnchorPath a = AnchorConversion.FromPath(rect)!;
        Assert.Equal(4, a.Count);
        Assert.True(a.Closed);
        Assert.All(a.Anchors, x => Assert.Equal(AnchorKind.Corner, x.Kind));
        VectorPath back = a.ToVectorPath();
        foreach (Vector2 p in rect.Points.Distinct()) Assert.Contains(back.Points, q => Vector2.Distance(p, q) < 1e-3f);
    }

    [Fact]
    public void Conversion_Ellipse_BecomesFourSmoothAnchors()
    {
        AnchorPath a = AnchorConversion.FromPath(Shape(ShapeKind.Ellipse, 0, 0, 100, 60))!;
        Assert.Equal(4, a.Count);
        Assert.True(a.Closed);
        Assert.All(a.Anchors, x => Assert.Equal(AnchorKind.Smooth, x.Kind));
    }

    [Fact]
    public void Conversion_RefusesSeveralSubPaths_AndEmpty()
    {
        VectorPath two = new PathBuilder().MoveTo(0, 0).LineTo(5, 5).MoveTo(10, 10).LineTo(20, 20).Build();
        Assert.Null(AnchorConversion.FromPath(two));
        Assert.Null(AnchorConversion.FromPath(VectorPath.Empty));
    }

    // ----- select / move -----

    [Fact]
    public void Click_SelectsTheTopObject_AndClickingNothingDeselects()
    {
        (VectorEditController edit, VectorSceneEditor scene, _, VectorObject a) = Rect();
        edit.Deselect();
        Assert.True(edit.PointerDown(new Vector2(50, 50), 1f));
        edit.PointerUp();
        Assert.Equal(a.Id, edit.SelectedId);
        Assert.False(edit.PointerDown(new Vector2(500, 500), 1f));
        Assert.Null(edit.SelectedId);
        Assert.Equal(1, scene.Scene.Count);
    }

    [Fact]
    public void BodyDrag_IsAPreviewUntilRelease_ThenOneUndoStep()
    {
        (VectorEditController edit, VectorSceneEditor scene, UndoStack history, VectorObject o) = Rect();
        Assert.True(edit.PointerDown(new Vector2(50, 50), 1f));
        edit.PointerMove(new Vector2(80, 70));
        Assert.Equal(1, history.UndoCount);                                           // nothing pushed while dragging
        Assert.Equal(o.Transform, Now(scene, o.Id).Transform);                        // the scene is untouched
        Near(30, 20, edit.DisplayObjects().First().Transform.Apply(0, 0));            // …but the display shows the preview
        Assert.True(edit.PointerUp());
        Assert.Equal(2, history.UndoCount);
        Near(30, 20, Now(scene, o.Id).Transform.Apply(0, 0));
        history.Undo();
        Near(0, 0, Now(scene, o.Id).Transform.Apply(0, 0));
    }

    [Fact]
    public void Release_WithoutMovement_PushesNothing_AndCancelDragDiscards()
    {
        (VectorEditController edit, _, UndoStack history, _) = Rect();
        edit.PointerDown(new Vector2(50, 50), 1f);
        Assert.False(edit.PointerUp());
        edit.PointerDown(new Vector2(50, 50), 1f);
        edit.PointerMove(new Vector2(90, 90));
        edit.CancelDrag();
        Assert.False(edit.IsDragging);
        Assert.Equal(1, history.UndoCount);
    }

    // ----- scale -----

    [Fact]
    public void ScaleHandle_ScalesAboutTheOppositeCorner()
    {
        (VectorEditController edit, VectorSceneEditor scene, _, VectorObject o) = Rect();
        Drag(edit, new Vector2(100, 100), new Vector2(200, 150));
        VectorObject r = Now(scene, o.Id);
        Near(0, 0, r.Transform.Apply(0, 0));
        Near(200, 150, r.Transform.Apply(100, 100));
    }

    [Fact]
    public void ScaleHandle_ShiftKeepsProportions_AltScalesFromTheCenter()
    {
        (VectorEditController edit, VectorSceneEditor scene, _, VectorObject o) = Rect();
        Drag(edit, new Vector2(100, 100), new Vector2(200, 120), shift: true);
        Near(200, 200, Now(scene, o.Id).Transform.Apply(100, 100));

        (VectorEditController e2, VectorSceneEditor s2, _, VectorObject o2) = Rect();
        Drag(e2, new Vector2(100, 100), new Vector2(150, 150), alt: true);
        Near(-50, -50, Now(s2, o2.Id).Transform.Apply(0, 0));
        Near(150, 150, Now(s2, o2.Id).Transform.Apply(100, 100));
    }

    [Fact]
    public void EdgeHandle_ScalesOneAxisOnly()
    {
        (VectorEditController edit, VectorSceneEditor scene, _, VectorObject o) = Rect();
        Drag(edit, new Vector2(100, 50), new Vector2(300, 90));                         // right-middle handle: only x changes
        Near(300, 100, Now(scene, o.Id).Transform.Apply(100, 100));
    }

    [Fact]
    public void Scale_OfARotatedObject_FollowsItsOwnAxes()
    {
        (VectorEditController edit, VectorSceneEditor scene, _, VectorObject o) = Rect();
        scene.Update(o.Id, x => x with { Transform = Affine2.Rotation(90, 50, 50) });   // the square turned a quarter: local right edge is now the BOTTOM
        VectorEditController e2 = new(scene);
        e2.Select(o.Id);
        EditOverlay ov = e2.GetOverlay(1f)!;
        Vector2 rightMid = ov.ScaleHandles.First(h => h.Part == EditPart.ScaleR).Position;
        Near(50, 100, (rightMid.X, rightMid.Y));
        Assert.True(e2.PointerDown(rightMid, 1f));
        e2.PointerMove(new Vector2(50, 150));                                           // pull it down by 50 → local width 100 → 150
        e2.PointerUp();
        Near(50, 150, Now(scene, o.Id).Transform.Apply(100, 50));
    }

    // ----- rotate -----

    [Fact]
    public void RotateHandle_FollowsThePointerAround_AndShiftSnapsTo15Degrees()
    {
        (VectorEditController edit, VectorSceneEditor scene, _, VectorObject o) = Rect();
        EditOverlay ov = edit.GetOverlay(1f)!;
        Near(50, -26, (ov.RotateHandle.X, ov.RotateHandle.Y));
        Drag(edit, ov.RotateHandle, new Vector2(126, 50));                              // from "up" to "right" = +90°
        Near(100, 50, Now(scene, o.Id).Transform.Apply(50, 0));

        (VectorEditController e2, VectorSceneEditor s2, _, VectorObject o2) = Rect();
        Drag(e2, e2.GetOverlay(1f)!.RotateHandle, new Vector2(50 + 76 * MathF.Cos(-1.2f), 50 + 76 * MathF.Sin(-1.2f)), shift: true);   // −90° → about −68.75° + 90° ≈ 21° → snaps to 15°
        (double x, double y) = Now(s2, o2.Id).Transform.Apply(50, 0);
        double deg = Math.Atan2(y - 50, x - 50) * 180 / Math.PI + 90;
        Assert.Equal(0.0, Math.Abs(deg / 15.0 - Math.Round(deg / 15.0)), 6);
    }

    // ----- node editing -----

    private static (VectorEditController Edit, VectorSceneEditor Scene, UndoStack History, VectorObject Obj) Triangle()
    {
        var history = new UndoStack();
        var scene = new VectorSceneEditor(history);
        AnchorPath tri = new([Anchor.Corner(0, 0), Anchor.Corner(100, 0), Anchor.Corner(50, 80)], true);
        VectorObject obj = scene.AddPenPath("tri", tri, new VectorStyle())!;
        var edit = new VectorEditController(scene);
        edit.Select(obj.Id);
        Assert.True(edit.EnterNodeMode());
        return (edit, scene, history, obj);
    }

    [Fact]
    public void NodeMode_DraggingAnAnchor_UpdatesAnchorsAndPath_InOneStep()
    {
        (VectorEditController edit, VectorSceneEditor scene, UndoStack history, VectorObject o) = Triangle();
        Assert.Equal(1, history.UndoCount);                                           // a pen path needs no conversion
        Drag(edit, new Vector2(100, 0), new Vector2(120, 10));
        VectorObject r = Now(scene, o.Id);
        Assert.Equal(new Vector2(120, 10), r.Anchors!.Anchors[1].Position);
        Assert.Equal(r.Anchors.ToVectorPath().Points, r.Path.Points);                 // invariant of lesson 24: Path == Anchors.ToVectorPath()
        Assert.Equal(2, history.UndoCount);
        history.Undo();
        Assert.Equal(new Vector2(100, 0), Now(scene, o.Id).Anchors!.Anchors[1].Position);
    }

    [Fact]
    public void NodeMode_Handles_AltBreaksTheTangent()
    {
        var history = new UndoStack();
        var scene = new VectorSceneEditor(history);
        AnchorPath path = new([new Anchor(new Vector2(0, 0), new Vector2(-30, 0), new Vector2(30, 0), AnchorKind.Smooth), Anchor.Corner(100, 100)], false);
        VectorObject o = scene.AddPenPath("c", path, new VectorStyle { Fill = null, Stroke = VectorColor.Black, StrokeWidth = 3f })!;
        var edit = new VectorEditController(scene);
        edit.Select(o.Id);
        edit.EnterNodeMode();
        Assert.True(edit.PointerDown(new Vector2(0, 0), 1f));                         // click the anchor: selects it (no movement)
        edit.PointerUp();
        Assert.Equal(0, edit.SelectedAnchor);
        Drag(edit, new Vector2(30, 0), new Vector2(30, 30), alt: true);
        Anchor a = Now(scene, o.Id).Anchors!.Anchors[0];
        Assert.Equal(new Vector2(30, 30), a.HandleOut);
        Assert.Equal(new Vector2(-30, 0), a.HandleIn);                                // Alt: the other handle stays
    }

    [Fact]
    public void EnterNodeMode_ConvertsAPlainShape_AsOneUndoStep()
    {
        (VectorEditController edit, VectorSceneEditor scene, UndoStack history, VectorObject o) = Rect();
        Assert.Null(o.Anchors);
        Assert.True(edit.EnterNodeMode());
        VectorObject r = Now(scene, o.Id);
        Assert.Equal(4, r.Anchors!.Count);
        Assert.Equal(r.Anchors.ToVectorPath().Points, r.Path.Points);
        Assert.Equal(2, history.UndoCount);
        history.Undo();
        Assert.Null(Now(scene, o.Id).Anchors);
    }

    [Fact]
    public void InsertAnchor_KeepsTheShape_DeleteAnchor_RemovesOne_ToggleChangesKind()
    {
        (VectorEditController edit, VectorSceneEditor scene, _, VectorObject o) = Triangle();
        Assert.True(edit.InsertAnchorAt(new Vector2(50, 1), 1f));                     // on the top edge
        Assert.Equal(4, Now(scene, o.Id).Anchors!.Count);
        Assert.Equal(1, edit.SelectedAnchor);
        Assert.Equal(0f, Now(scene, o.Id).Anchors!.Anchors[1].Position.Y, 2);
        Assert.False(edit.InsertAnchorAt(new Vector2(300, 300), 1f));                 // far from the outline: nothing

        Assert.True(edit.DeleteSelection());
        Assert.Equal(3, Now(scene, o.Id).Anchors!.Count);

        Assert.True(edit.ToggleAnchorAt(new Vector2(0, 0), 1f));
        Assert.Equal(AnchorKind.Smooth, Now(scene, o.Id).Anchors!.Anchors[0].Kind);
    }

    [Fact]
    public void DeleteSelection_WithoutAnAnchor_RemovesTheObject_AndNudgeMovesIt()
    {
        (VectorEditController edit, VectorSceneEditor scene, UndoStack history, VectorObject o) = Rect();
        Assert.True(edit.Nudge(new Vector2(5, 0)));
        Near(5, 0, Now(scene, o.Id).Transform.Apply(0, 0));
        Assert.Equal(2, history.UndoCount);
        Assert.True(edit.DeleteSelection());
        Assert.Equal(0, scene.Scene.Count);
        Assert.Null(edit.SelectedId);
        history.Undo();
        Assert.Equal(1, scene.Scene.Count);
    }

    // ----- overlay -----

    [Fact]
    public void Overlay_HasABox_EightHandles_AndFollowsTheTransform()
    {
        (VectorEditController edit, VectorSceneEditor scene, _, VectorObject o) = Rect();
        EditOverlay ov = edit.GetOverlay(1f)!;
        Assert.Equal(4, ov.Box.Length);
        Assert.Equal(8, ov.ScaleHandles.Count);
        Assert.Empty(ov.Nodes);

        scene.Update(o.Id, x => x with { Transform = Affine2.Rotation(90, 50, 50) });
        EditOverlay turned = edit.GetOverlay(1f)!;
        Near(100, 0, (turned.Box[0].X, turned.Box[0].Y));
    }

    [Fact]
    public void AStraightLine_HasNoHeightHandles_ButCanStillBeMoved()
    {
        var history = new UndoStack();
        var scene = new VectorSceneEditor(history);
        VectorObject line = VectorObject.Create("line", Shape(ShapeKind.Line, 0, 0, 100, 0), new VectorStyle { Fill = null, Stroke = VectorColor.Black, StrokeWidth = 4f });
        scene.Add(line);
        var edit = new VectorEditController(scene);
        edit.Select(line.Id);
        Assert.Equal(EditPart.None, edit.HitHandle(new Vector2(50, 0), 1f).Part);      // top / bottom middle would sit on the line itself
        Drag(edit, new Vector2(50, 0), new Vector2(50, 40));
        Near(0, 40, scene.Scene.Find(line.Id)!.Transform.Apply(0, 0));
    }

    [Fact]
    public void ZoomMakesTheHandlesEasierToHit()
    {
        (VectorEditController edit, _, _, _) = Rect();
        Assert.Equal(EditPart.ScaleBR, edit.HitHandle(new Vector2(104, 104), 1f).Part);       // 5.7 px away ≤ 7 px → hit
        Assert.Equal(EditPart.None, edit.HitHandle(new Vector2(104, 104), 4f).Part);    // at 400 % the same canvas distance is 22 screen px
    }
}

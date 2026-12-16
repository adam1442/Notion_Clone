using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Vector;

public enum EditPart { None, Body, ScaleTL, ScaleT, ScaleTR, ScaleR, ScaleBR, ScaleB, ScaleBL, ScaleL, Rotate, Anchor, HandleIn, HandleOut }

public readonly record struct EditHit(EditPart Part, int Index = -1);

/// <summary>One anchor as the overlay draws it (canvas pixels). Handles are only given for the selected anchor.</summary>
public readonly record struct NodeView(Vector2 Position, Vector2? HandleIn, Vector2? HandleOut, bool Selected);

/// <summary>Everything the window draws for the selected object, in canvas pixels. <see cref="Box"/> is the object's local bounding box mapped through its transform (it rotates with the object).</summary>
public sealed record EditOverlay(Vector2[] Box, IReadOnlyList<(EditPart Part, Vector2 Position)> ScaleHandles, Vector2 RotateStem, Vector2 RotateHandle, IReadOnlyList<NodeView> Nodes, bool NodeMode);

/// <summary>
/// Selecting and editing live vector objects (lesson 28). No WPF: the window forwards pointer positions in canvas pixels.
///   press   → handle hit? start that edit : object hit? select + start moving : deselect
///   move    → computes a PREVIEW copy of the object (the scene and the undo stack are untouched while dragging)
///   release → ONE <see cref="VectorSceneEditor.Update"/> = one undo step
/// Object mode edits the object's <see cref="Affine2"/> (move, scale in LOCAL axes, rotate). Node mode edits anchors and handles (lesson 24 math).
/// </summary>
public sealed class VectorEditController(VectorSceneEditor editor, float handleRadiusScreenPx = 7f, float bodyToleranceScreenPx = 6f, float rotateOffsetScreenPx = 26f)
{
    private VectorObject? _original;
    private VectorObject? _preview;
    private EditHit _part;
    private Vector2 _start;
    private Vector2 _startLocal;

    public Guid? SelectedId { get; private set; }

    public bool NodeMode { get; private set; }

    public int SelectedAnchor { get; private set; } = -1;

    public bool IsDragging => _original is not null;

    public VectorObject? Selected => SelectedId is { } id ? Display(id) : null;

    private VectorObject? Display(Guid id) => _preview is not null && _preview.Id == id ? _preview : editor.Scene.Find(id);

    /// <summary>The scene's objects with the one being dragged replaced by its preview — what the window should draw.</summary>
    public IEnumerable<VectorObject> DisplayObjects() => editor.Scene.Objects.Select(o => _preview is not null && _preview.Id == o.Id ? _preview : o);

    public void Select(Guid id)
    {
        if (editor.Scene.Find(id) is null) return;
        SelectedId = id;
        NodeMode = false;
        SelectedAnchor = -1;
    }

    public void Deselect()
    {
        SelectedId = null;
        NodeMode = false;
        SelectedAnchor = -1;
        _original = _preview = null;
    }

    // ---------- geometry helpers ----------

    public static (float L, float T, float R, float B) LocalBounds(VectorPath path)
    {
        if (path.Points.Count == 0) return (0, 0, 0, 0);
        float l = float.MaxValue, t = float.MaxValue, r = float.MinValue, b = float.MinValue;
        foreach (Vector2 p in path.Points)
        {
            l = MathF.Min(l, p.X); t = MathF.Min(t, p.Y); r = MathF.Max(r, p.X); b = MathF.Max(b, p.Y);
        }

        return (l, t, r, b);
    }

    private static Vector2 ToCanvas(VectorObject o, Vector2 local)
    {
        (double x, double y) = o.Transform.Apply(local.X, local.Y);
        return new Vector2((float)x, (float)y);
    }

    private static Vector2 ToLocal(VectorObject o, Vector2 canvas)
    {
        if (!o.Transform.TryInvert(out Affine2 inv)) return canvas;
        (double x, double y) = inv.Apply(canvas.X, canvas.Y);
        return new Vector2((float)x, (float)y);
    }

    private static (EditPart Part, float U, float V)[] HandleTable { get; } =
    [
        (EditPart.ScaleTL, 0f, 0f), (EditPart.ScaleT, 0.5f, 0f), (EditPart.ScaleTR, 1f, 0f), (EditPart.ScaleR, 1f, 0.5f),
        (EditPart.ScaleBR, 1f, 1f), (EditPart.ScaleB, 0.5f, 1f), (EditPart.ScaleBL, 0f, 1f), (EditPart.ScaleL, 0f, 0.5f),
    ];

    /// <summary>What the window draws for the selection (null when nothing is selected).</summary>
    public EditOverlay? GetOverlay(float zoom)
    {
        VectorObject? o = Selected;
        if (o is null) return null;
        (float l, float t, float r, float b) = LocalBounds(o.Path);
        Vector2[] box = [ToCanvas(o, new(l, t)), ToCanvas(o, new(r, t)), ToCanvas(o, new(r, b)), ToCanvas(o, new(l, b))];
        var handles = HandleTable.Select(h => (h.Part, ToCanvas(o, new Vector2(l + (r - l) * h.U, t + (b - t) * h.V)))).ToArray();
        Vector2 topMid = ToCanvas(o, new Vector2((l + r) / 2f, t));
        Vector2 center = ToCanvas(o, new Vector2((l + r) / 2f, (t + b) / 2f));
        Vector2 dir = topMid - center;
        dir = dir.LengthSquared() < 1e-6f ? new Vector2(0, -1) : Vector2.Normalize(dir);
        Vector2 rotate = topMid + dir * (rotateOffsetScreenPx / MathF.Max(zoom, 0.0001f));

        var nodes = new List<NodeView>();
        if (NodeMode && o.Anchors is { } anchors)
        {
            for (int i = 0; i < anchors.Count; i++)
            {
                Anchor a = anchors.Anchors[i];
                bool sel = i == SelectedAnchor;
                nodes.Add(new NodeView(ToCanvas(o, a.Position),
                    sel && a.HandleIn != Vector2.Zero ? ToCanvas(o, a.AbsoluteIn) : null,
                    sel && a.HandleOut != Vector2.Zero ? ToCanvas(o, a.AbsoluteOut) : null, sel));
            }
        }

        return new EditOverlay(box, handles, topMid, rotate, nodes, NodeMode);
    }

    // ---------- hit testing ----------

    public EditHit HitHandle(Vector2 canvasPoint, float zoom)
    {
        VectorObject? o = Selected;
        if (o is null) return default;
        float radius = handleRadiusScreenPx / MathF.Max(zoom, 0.0001f);
        EditOverlay ov = GetOverlay(zoom)!;

        if (NodeMode)
        {
            if (SelectedAnchor >= 0 && SelectedAnchor < ov.Nodes.Count)
            {
                NodeView n = ov.Nodes[SelectedAnchor];
                if (n.HandleIn is { } hi && Vector2.Distance(hi, canvasPoint) <= radius) return new EditHit(EditPart.HandleIn, SelectedAnchor);
                if (n.HandleOut is { } ho && Vector2.Distance(ho, canvasPoint) <= radius) return new EditHit(EditPart.HandleOut, SelectedAnchor);
            }

            for (int i = 0; i < ov.Nodes.Count; i++)
                if (Vector2.Distance(ov.Nodes[i].Position, canvasPoint) <= radius) return new EditHit(EditPart.Anchor, i);
            return default;
        }

        if (Vector2.Distance(ov.RotateHandle, canvasPoint) <= radius) return new EditHit(EditPart.Rotate);
        (float l, float t, float r, float b) = LocalBounds(o.Path);
        foreach ((EditPart part, Vector2 pos) in ov.ScaleHandles)
        {
            bool needsWidth = part is EditPart.ScaleTL or EditPart.ScaleTR or EditPart.ScaleBR or EditPart.ScaleBL or EditPart.ScaleL or EditPart.ScaleR;
            bool needsHeight = part is EditPart.ScaleTL or EditPart.ScaleTR or EditPart.ScaleBR or EditPart.ScaleBL or EditPart.ScaleT or EditPart.ScaleB;
            if ((needsWidth && r - l < 1e-3f) || (needsHeight && b - t < 1e-3f)) continue;     // a straight horizontal line has no height to scale
            if (Vector2.Distance(pos, canvasPoint) <= radius) return new EditHit(part);
        }

        return default;
    }

    // ---------- pointer ----------

    /// <summary>Returns true when a drag started (the window then captures the mouse).</summary>
    public bool PointerDown(Vector2 canvasPoint, float zoom)
    {
        if (_original is not null) return false;
        EditHit hit = HitHandle(canvasPoint, zoom);
        if (hit.Part == EditPart.None)
        {
            VectorObject? obj = editor.Scene.HitTest(canvasPoint, bodyToleranceScreenPx / MathF.Max(zoom, 0.0001f));
            if (obj is null)
            {
                Deselect();
                return false;
            }

            if (SelectedId != obj.Id) Select(obj.Id);
            hit = new EditHit(EditPart.Body);
        }

        _original = Selected;
        _part = hit;
        _start = canvasPoint;
        _startLocal = ToLocal(_original!, canvasPoint);
        if (hit.Part == EditPart.Anchor) SelectedAnchor = hit.Index;
        return true;
    }

    public void PointerMove(Vector2 canvasPoint, bool shift = false, bool alt = false)
    {
        if (_original is null) return;
        _preview = Compute(_original, canvasPoint, shift, alt);
    }

    /// <summary>Commits the drag as one undo step. False when nothing changed.</summary>
    public bool PointerUp()
    {
        if (_original is null) return false;
        VectorObject original = _original;
        VectorObject? result = _preview;
        EditPart part = _part.Part;
        _original = null;
        _preview = null;
        if (result is null || result == original) return false;
        string name = part switch { EditPart.Body => "Move shape", EditPart.Rotate => "Rotate shape", EditPart.Anchor => "Move anchor", EditPart.HandleIn or EditPart.HandleOut => "Edit handle", _ => "Scale shape" };
        return editor.Update(original.Id, _ => result, name);
    }

    public void CancelDrag()
    {
        _original = null;
        _preview = null;
    }

    private VectorObject Compute(VectorObject o, Vector2 p, bool shift, bool alt)
    {
        switch (_part.Part)
        {
            case EditPart.Body:
                Vector2 d = p - _start;
                return o with { Transform = o.Transform.Then(Affine2.Translation(d.X, d.Y)) };

            case EditPart.Rotate:
                (float l, float t, float r, float b) = LocalBounds(o.Path);
                Vector2 c = ToCanvas(o, new Vector2((l + r) / 2f, (t + b) / 2f));
                double a0 = Math.Atan2(_start.Y - c.Y, _start.X - c.X), a1 = Math.Atan2(p.Y - c.Y, p.X - c.X);
                double deg = (a1 - a0) * 180.0 / Math.PI;
                if (shift) deg = Math.Round(deg / 15.0) * 15.0;
                return o with { Transform = o.Transform.Then(Affine2.Rotation(deg, c.X, c.Y)) };

            case EditPart.Anchor or EditPart.HandleIn or EditPart.HandleOut:
                if (o.Anchors is not { } anchors) return o;
                Vector2 local = ToLocal(o, p);
                AnchorPath edited = _part.Part == EditPart.Anchor
                    ? AnchorEditing.MoveAnchor(anchors, _part.Index, local - _startLocal)
                    : AnchorEditing.MoveHandle(anchors, _part.Index, _part.Part == EditPart.HandleIn ? HandleSide.In : HandleSide.Out, local, breakTangent: alt);
                return o with { Anchors = edited, Path = edited.ToVectorPath() };

            default:
                return Scale(o, p, shift, alt);
        }
    }

    /// <summary>
    /// Scaling happens in the object's LOCAL axes, about the opposite edge (or the center with Alt):
    ///   s = (pointer.local − pivot) / (start.local − pivot)  per moved axis;  Transform' = Scale(s, pivot) ∘ Transform   (Scale first, then the old transform)
    /// so a rotated object stretches along its own sides. Shift on a corner keeps the proportions.
    /// </summary>
    private VectorObject Scale(VectorObject o, Vector2 p, bool shift, bool alt)
    {
        (float l, float t, float r, float b) = LocalBounds(o.Path);
        EditPart part = _part.Part;
        int xs = part is EditPart.ScaleTR or EditPart.ScaleR or EditPart.ScaleBR ? 1 : part is EditPart.ScaleTL or EditPart.ScaleL or EditPart.ScaleBL ? -1 : 0;
        int ys = part is EditPart.ScaleBL or EditPart.ScaleB or EditPart.ScaleBR ? 1 : part is EditPart.ScaleTL or EditPart.ScaleT or EditPart.ScaleTR ? -1 : 0;
        float px = alt ? (l + r) / 2f : xs > 0 ? l : r;
        float py = alt ? (t + b) / 2f : ys > 0 ? t : b;
        Vector2 now = ToLocal(o, p);
        float sx = xs == 0 ? 1f : Factor(now.X - px, _startLocal.X - px);
        float sy = ys == 0 ? 1f : Factor(now.Y - py, _startLocal.Y - py);
        if (shift && xs != 0 && ys != 0)
        {
            float uniform = MathF.Abs(sx) >= MathF.Abs(sy) ? sx : sy;
            sx = sy = uniform;
        }

        return o with { Transform = Affine2.Scale(sx, sy, px, py).Then(o.Transform) };
    }

    private static float Factor(float now, float start)
    {
        if (MathF.Abs(start) < 1e-4f) return 1f;
        float s = now / start;
        return MathF.Abs(s) < 0.01f ? (s < 0f ? -0.01f : 0.01f) : s;      // never collapse to a singular matrix
    }

    // ---------- instant edits (each one undo step) ----------

    /// <summary>Switches the selected object to node editing. A plain shape is converted to anchors first (one undo step); false when that is impossible (several sub-paths).</summary>
    public bool EnterNodeMode()
    {
        VectorObject? o = Selected;
        if (o is null) return false;
        if (o.Anchors is null)
        {
            AnchorPath? converted = AnchorConversion.FromPath(o.Path);
            if (converted is null) return false;
            editor.Update(o.Id, x => x with { Anchors = converted, Path = converted.ToVectorPath() }, "Convert to editable path");
        }

        NodeMode = true;
        SelectedAnchor = -1;
        return true;
    }

    public void ExitNodeMode()
    {
        NodeMode = false;
        SelectedAnchor = -1;
    }

    /// <summary>Delete the selected anchor (node mode) or the whole object.</summary>
    public bool DeleteSelection()
    {
        if (SelectedId is not { } id) return false;
        if (NodeMode && SelectedAnchor >= 0)
        {
            int index = SelectedAnchor;
            SelectedAnchor = -1;
            bool done = editor.EditAnchors(id, path => AnchorEditing.DeleteAnchor(path, index), "Delete anchor");
            if (editor.Scene.Find(id) is null) Deselect();
            return done;
        }

        bool removed = editor.Remove(id);
        Deselect();
        return removed;
    }

    /// <summary>Adds an anchor on the outline at the point (node mode; the shape does not change). The new anchor becomes selected.</summary>
    public bool InsertAnchorAt(Vector2 canvasPoint, float zoom)
    {
        VectorObject? o = Selected;
        if (o?.Anchors is not { SegmentCount: > 0 } path) return false;
        float tolerance = bodyToleranceScreenPx / MathF.Max(zoom, 0.0001f);
        (int segment, float t, float distance) = Nearest(o, path, canvasPoint);
        if (distance > tolerance) return false;
        bool done = editor.EditAnchors(o.Id, p => AnchorEditing.InsertAnchor(p, segment, t), "Add anchor");
        if (done) SelectedAnchor = segment + 1;
        return done;
    }

    /// <summary>Corner ⇄ smooth for the anchor under the point.</summary>
    public bool ToggleAnchorAt(Vector2 canvasPoint, float zoom)
    {
        EditHit hit = HitHandle(canvasPoint, zoom);
        if (hit.Part != EditPart.Anchor || SelectedId is not { } id) return false;
        SelectedAnchor = hit.Index;
        return editor.EditAnchors(id, p => AnchorEditing.ToggleKind(p, hit.Index), "Convert anchor");
    }

    public bool Nudge(Vector2 canvasDelta)
    {
        if (SelectedId is not { } id || Selected is not { } o) return false;
        if (NodeMode && SelectedAnchor >= 0 && o.Anchors is not null)
        {
            Vector2 local = ToLocal(o, canvasDelta + ToCanvas(o, Vector2.Zero)) ;
            return editor.EditAnchors(id, p => AnchorEditing.MoveAnchor(p, SelectedAnchor, local), "Nudge anchor");
        }

        return editor.Update(id, x => x with { Transform = x.Transform.Then(Affine2.Translation(canvasDelta.X, canvasDelta.Y)) }, "Nudge shape");
    }

    private static Vector2 Bezier(Anchor a, Anchor b, float t)
    {
        if (a.HandleOut == Vector2.Zero && b.HandleIn == Vector2.Zero) return Vector2.Lerp(a.Position, b.Position, t);
        float u = 1f - t;
        return u * u * u * a.Position + 3f * u * u * t * a.AbsoluteOut + 3f * u * t * t * b.AbsoluteIn + t * t * t * b.Position;
    }

    private static (int Segment, float T, float Distance) Nearest(VectorObject o, AnchorPath path, Vector2 canvasPoint)
    {
        (int bestS, float bestT, float best) = (0, 0f, float.MaxValue);
        for (int s = 0; s < path.SegmentCount; s++)
        {
            Anchor a = path.Anchors[s], b = path.Anchors[(s + 1) % path.Count];
            for (int i = 1; i < 32; i++)                                     // interior samples only: an anchor already exists at t = 0 and t = 1
            {
                float t = i / 32f;
                float d = Vector2.Distance(ToCanvas(o, Bezier(a, b, t)), canvasPoint);
                if (d < best) (bestS, bestT, best) = (s, t, d);
            }
        }

        return (bestS, bestT, best);
    }
}

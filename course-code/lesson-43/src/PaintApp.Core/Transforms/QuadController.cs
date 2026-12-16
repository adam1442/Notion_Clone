using PaintApp.Core.Geometry;

namespace PaintApp.Core.Transforms;

public enum QuadKind
{
    /// <summary>Every corner and every edge moves freely.</summary>
    Distort,

    /// <summary>Only corners, and each move is mirrored on its neighbor (one vanishing point).</summary>
    Perspective,
}

/// <summary>
/// The interactive side of Distort / Perspective (lesson 41, our design). Like <see cref="FreeTransformController"/> it owns no pixels;
/// it edits one <see cref="Quad"/>. The quad must stay USABLE — strictly convex, with a homography that has no pole inside the box.
/// A pointer position that would break that is ignored and the quad keeps its last usable shape (the handle "sticks" until the
/// pointer comes back to a legal place). Steps inside the session use a private undo list of quads.
/// </summary>
public sealed class QuadController
{
    private readonly List<Quad> _undo = [];
    private readonly List<Quad> _redo = [];
    private Quad _current;
    private bool _dragging;
    private Quad _dragStart;
    private (double X, double Y) _from;

    public QuadController(PixelRect box, Quad start, QuadKind kind)
    {
        if (!IsUsable(box, start)) throw new ArgumentException("The starting quad is not usable.", nameof(start));
        Box = box;
        Original = Quad.FromRect(box);
        _current = start;
        Kind = kind;
    }

    public PixelRect Box { get; }

    /// <summary>The corners of the untouched box: the state in which the transform changes nothing.</summary>
    public Quad Original { get; }

    public QuadKind Kind { get; set; }

    public Quad Current => _current;

    public bool HasChanged => _current != Original;

    public bool IsDragging => _dragging;

    public TransformHandle ActiveHandle { get; private set; }

    public bool CanUndoStep => _undo.Count > 0;

    public bool CanRedoStep => _redo.Count > 0;

    public static bool IsUsable(PixelRect box, Quad q) => q.IsStrictlyConvex() && Homography.TryFromQuad(box.Width, box.Height, q, out _);

    /// <summary>Source-local → canvas. Never fails for a usable quad.</summary>
    public ProjectiveWarp CreateWarp() =>
        Homography.TryFromQuad(Box.Width, Box.Height, _current, out Homography h)
            ? new ProjectiveWarp(h, !HasChanged)
            : new ProjectiveWarp(Homography.Identity, true);

    /// <summary>Corners first (so they win over the side handles when close). Perspective has no side handles.</summary>
    public IReadOnlyList<TransformHandle> VisibleHandles() => Kind == QuadKind.Perspective
        ? [TransformHandle.TopLeft, TransformHandle.TopRight, TransformHandle.BottomRight, TransformHandle.BottomLeft]
        :
        [
            TransformHandle.TopLeft, TransformHandle.TopRight, TransformHandle.BottomRight, TransformHandle.BottomLeft,
            TransformHandle.Top, TransformHandle.Right, TransformHandle.Bottom, TransformHandle.Left,
        ];

    public (double X, double Y) HandlePoint(TransformHandle handle)
    {
        int corner = QuadMath.CornerIndex(handle);
        if (corner >= 0) return _current[corner];
        int edge = QuadMath.EdgeIndex(handle);
        if (edge < 0) return _current.Centroid;
        (double ax, double ay) = _current[edge];
        (double bx, double by) = _current[(edge + 1) % 4];
        return ((ax + bx) / 2, (ay + by) / 2);
    }

    public TransformHandle HitTest(double x, double y, double zoom)
    {
        double r = FreeTransformController.HandleRadiusPx / Math.Max(zoom, 1e-6);
        foreach (TransformHandle h in VisibleHandles())
        {
            if (QuadMath.Distance(HandlePoint(h), (x, y)) <= r) return h;
        }

        if (_current.Contains(x, y)) return TransformHandle.Body;

        double ring = FreeTransformController.RotateRingPx / Math.Max(zoom, 1e-6);
        double best = double.MaxValue;
        for (int i = 0; i < 4; i++) best = Math.Min(best, QuadMath.DistanceToSegment((x, y), _current[i], _current[(i + 1) % 4]));
        return best <= ring ? TransformHandle.Rotate : TransformHandle.None;
    }

    public bool PointerDown(double x, double y, double zoom)
    {
        if (_dragging) return false;
        TransformHandle handle = HitTest(x, y, zoom);
        if (handle == TransformHandle.None) return false;

        ActiveHandle = handle;
        _dragging = true;
        _dragStart = _current;
        _from = (x, y);
        return true;
    }

    public void PointerMove(double x, double y, TransformModifiers mods)
    {
        if (!_dragging) return;
        (double X, double Y) to = (x, y);
        int corner = QuadMath.CornerIndex(ActiveHandle);
        int edge = QuadMath.EdgeIndex(ActiveHandle);

        Quad candidate;
        if (ActiveHandle == TransformHandle.Body) candidate = QuadMath.MoveAll(_dragStart, _from, to, mods);
        else if (ActiveHandle == TransformHandle.Rotate) candidate = QuadMath.RotateAll(_dragStart, _from, to, mods);
        else if (corner >= 0)
            candidate = Kind == QuadKind.Perspective
                ? QuadMath.Perspective(_dragStart, corner, _from, to)
                : QuadMath.MoveCorner(_dragStart, corner, _from, to, mods);
        else if (edge >= 0 && Kind == QuadKind.Distort) candidate = QuadMath.MoveEdge(_dragStart, edge, _from, to, mods);
        else return;

        if (IsUsable(Box, candidate)) _current = candidate;
    }

    /// <summary>True when the drag changed the quad (and so became one step of the session).</summary>
    public bool PointerUp()
    {
        if (!_dragging) return false;
        _dragging = false;
        ActiveHandle = TransformHandle.None;
        bool changed = _current != _dragStart;
        if (changed) PushStep(_dragStart);
        return changed;
    }

    public void CancelDrag()
    {
        if (!_dragging) return;
        _dragging = false;
        _current = _dragStart;
        ActiveHandle = TransformHandle.None;
    }

    private void PushStep(Quad before)
    {
        _undo.Add(before);
        _redo.Clear();
    }

    public bool UndoStep()
    {
        if (_dragging || _undo.Count == 0) return false;
        _redo.Add(_current);
        _current = _undo[^1];
        _undo.RemoveAt(_undo.Count - 1);
        return true;
    }

    public bool RedoStep()
    {
        if (_dragging || _redo.Count == 0) return false;
        _undo.Add(_current);
        _current = _redo[^1];
        _redo.RemoveAt(_redo.Count - 1);
        return true;
    }

    /// <summary>Arrow keys: the whole quad moves. False when the result would not be usable.</summary>
    public bool Nudge(double dx, double dy)
    {
        if (_dragging) return false;
        Quad moved = _current.Offset(dx, dy);
        if (!IsUsable(Box, moved)) return false;
        PushStep(_current);
        _current = moved;
        return true;
    }

    /// <summary>Back to the untouched box (one step, so it can be undone).</summary>
    public bool Reset()
    {
        if (_dragging || !HasChanged) return false;
        PushStep(_current);
        _current = Original;
        return true;
    }
}

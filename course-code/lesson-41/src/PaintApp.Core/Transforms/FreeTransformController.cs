using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Transforms;

/// <summary>
/// The interactive side of Ctrl+T (our design). It owns no pixels: it only edits <see cref="LayerTransform.Matrix"/>, so the
/// session guarantees of lesson 21b hold — the original pixels are never modified before <see cref="Commit"/>, Cancel needs no cleanup
/// and the whole session is ONE undo step in the document history. Steps INSIDE the session (Ctrl+Z while the handles are visible)
/// use a small private stack of (matrix, pivot) states.
///
/// All coordinates are canvas pixels; "zoom" is the view zoom (screen px per canvas px) so handle sizes stay constant on screen.
/// While a drag is running the preview uses <see cref="ResampleMode.Nearest"/> (cheap); on release the user's mode is restored.
/// </summary>
public sealed class FreeTransformController
{
    public const double HandleRadiusPx = 7;
    public const double RotateRingPx = 28;
    private const double MinSideLengthInHandles = 3;

    private readonly LayerTransform _layer;
    private ResampleMode _finalMode;
    private readonly List<State> _undo = [];
    private readonly List<State> _redo = [];

    private (double X, double Y) _pivot;
    private bool _dragging;
    private State _dragStart;
    private (double X, double Y) _from;

    private readonly record struct State(Affine2 Matrix, (double X, double Y) Pivot);

    public FreeTransformController(LayerTransform layer)
    {
        _layer = layer;
        _finalMode = layer.Mode;
        Box = layer.SourceRect;
        _pivot = (Box.X + Box.Width / 2.0, Box.Y + Box.Height / 2.0);
    }

    /// <summary>
    /// Quality used when no drag is running (lesson 32b: the options panel can change it mid-session). While a drag runs the layer uses
    /// <see cref="ResampleMode.Nearest"/>; the new value is applied at once only when no drag is running.
    /// </summary>
    public ResampleMode FinalMode
    {
        get => _finalMode;
        set
        {
            _finalMode = value;
            if (!_dragging) _layer.Mode = value;
        }
    }

    /// <summary>The lifted rectangle in canvas coordinates BEFORE the transform (the "local" space).</summary>
    public PixelRect Box { get; }

    public Affine2 Matrix => _layer.Matrix;

    /// <summary>Pivot in local space; it travels with the box.</summary>
    public (double X, double Y) Pivot => _pivot;

    public (double X, double Y) PivotCanvas => Matrix.Apply(_pivot.X, _pivot.Y);

    public bool IsDragging => _dragging;

    public TransformHandle ActiveHandle { get; private set; }

    public bool CanUndoStep => _undo.Count > 0;

    public bool CanRedoStep => _redo.Count > 0;

    public bool HasChanged => !Matrix.IsIdentity;

    /// <summary>Scale, rotation and shear as the options bar shows them; false when the matrix is collapsed.</summary>
    public bool TryGetParts(out AffineParts parts) => AffineParts.TryDecompose(Matrix, out parts);

    /// <summary>Top-left, top-right, bottom-right, bottom-left of the box in canvas coordinates.</summary>
    public (double X, double Y)[] Corners() =>
    [
        Matrix.Apply(Box.X, Box.Y),
        Matrix.Apply(Box.Right, Box.Y),
        Matrix.Apply(Box.Right, Box.Bottom),
        Matrix.Apply(Box.X, Box.Bottom),
    ];

    public (double X, double Y) HandlePoint(TransformHandle handle)
    {
        (double x, double y) = FreeTransformMath.LocalHandle(Box, handle);
        return Matrix.Apply(x, y);
    }

    /// <summary>Handles the UI should draw. Side handles disappear when their edge is too short on screen (they would cover the body).</summary>
    public IReadOnlyList<TransformHandle> VisibleHandles(double zoom)
    {
        var list = new List<TransformHandle>
        {
            TransformHandle.TopLeft, TransformHandle.TopRight, TransformHandle.BottomRight, TransformHandle.BottomLeft,
        };
        (double X, double Y)[] c = Corners();
        double minLength = MinSideLengthInHandles * HandleRadiusPx / zoom;
        if (Distance(c[0], c[1]) >= minLength) { list.Add(TransformHandle.Top); list.Add(TransformHandle.Bottom); }
        if (Distance(c[1], c[2]) >= minLength) { list.Add(TransformHandle.Right); list.Add(TransformHandle.Left); }
        return list;
    }

    public TransformHandle HitTest(double x, double y, double zoom)
    {
        double r = HandleRadiusPx / Math.Max(zoom, 1e-6);
        (double X, double Y) point = (x, y);

        if (Distance(PivotCanvas, point) <= r) return TransformHandle.Pivot;

        IReadOnlyList<TransformHandle> handles = VisibleHandles(zoom);
        foreach (TransformHandle h in handles)   // corners come first in the list, so they win over side handles when close
        {
            if (Distance(HandlePoint(h), point) <= r) return h;
        }

        bool inside = Matrix.TryInvert(out Affine2 inverse) && Contains(inverse.Apply(x, y));
        if (inside) return TransformHandle.Body;

        return DistanceToQuad(point) <= RotateRingPx / Math.Max(zoom, 1e-6) ? TransformHandle.Rotate : TransformHandle.None;
    }

    private bool Contains((double X, double Y) local) =>
        local.X >= Box.X && local.X <= Box.Right && local.Y >= Box.Y && local.Y <= Box.Bottom;

    private double DistanceToQuad((double X, double Y) p)
    {
        (double X, double Y)[] c = Corners();
        double best = double.MaxValue;
        for (int i = 0; i < 4; i++) best = Math.Min(best, DistanceToSegment(p, c[i], c[(i + 1) % 4]));
        return best;
    }

    private static double Distance((double X, double Y) a, (double X, double Y) b) => Math.Sqrt((a.X - b.X) * (a.X - b.X) + (a.Y - b.Y) * (a.Y - b.Y));

    private static double DistanceToSegment((double X, double Y) p, (double X, double Y) a, (double X, double Y) b)
    {
        double dx = b.X - a.X, dy = b.Y - a.Y;
        double len2 = dx * dx + dy * dy;
        double t = len2 < 1e-12 ? 0 : Math.Clamp(((p.X - a.X) * dx + (p.Y - a.Y) * dy) / len2, 0, 1);
        return Distance(p, (a.X + t * dx, a.Y + t * dy));
    }

    // ───────────────────────── pointer session ─────────────────────────

    public bool PointerDown(double x, double y, double zoom)
    {
        if (_dragging) return false;
        TransformHandle handle = HitTest(x, y, zoom);
        if (handle == TransformHandle.None) return false;

        ActiveHandle = handle;
        _dragging = true;
        _dragStart = new State(Matrix, _pivot);
        _from = (x, y);
        _layer.Mode = ResampleMode.Nearest;
        return true;
    }

    public void PointerMove(double x, double y, TransformModifiers mods)
    {
        if (!_dragging) return;
        (double X, double Y) to = (x, y);
        Affine2 start = _dragStart.Matrix;

        switch (ActiveHandle)
        {
            case TransformHandle.Body:
                _layer.Matrix = FreeTransformMath.Move(start, _from, to, mods);
                break;
            case TransformHandle.Rotate:
                _layer.Matrix = FreeTransformMath.Rotate(start, _dragStart.Pivot, _from, to, mods);
                break;
            case TransformHandle.Pivot:
                if (start.TryInvert(out Affine2 inverse)) _pivot = inverse.Apply(x, y);
                break;
            default:
                _layer.Matrix = FreeTransformMath.IsSideHandle(ActiveHandle) && mods.HasFlag(TransformModifiers.Ctrl)
                    ? FreeTransformMath.Skew(start, Box, ActiveHandle, _dragStart.Pivot, to, mods)
                    : FreeTransformMath.Scale(start, Box, ActiveHandle, _dragStart.Pivot, to, mods);
                break;
        }
    }

    /// <summary>Ends the drag. Returns true when it changed anything (and so became one step of the session).</summary>
    public bool PointerUp()
    {
        if (!_dragging) return false;
        _dragging = false;
        _layer.Mode = _finalMode;
        ActiveHandle = TransformHandle.None;

        bool changed = _layer.Matrix != _dragStart.Matrix || _pivot != _dragStart.Pivot;
        if (changed) PushStep(_dragStart);
        return changed;
    }

    /// <summary>Esc during a drag: back to the state at the start of the drag; nothing is recorded.</summary>
    public void CancelDrag()
    {
        if (!_dragging) return;
        _dragging = false;
        _layer.Matrix = _dragStart.Matrix;
        _pivot = _dragStart.Pivot;
        _layer.Mode = _finalMode;
        ActiveHandle = TransformHandle.None;
    }

    private void PushStep(State before)
    {
        _undo.Add(before);
        _redo.Clear();
    }

    private State Current => new(Matrix, _pivot);

    private void Restore(State s)
    {
        _layer.Matrix = s.Matrix;
        _pivot = s.Pivot;
    }

    public bool UndoStep()
    {
        if (_dragging || _undo.Count == 0) return false;
        _redo.Add(Current);
        State s = _undo[^1];
        _undo.RemoveAt(_undo.Count - 1);
        Restore(s);
        return true;
    }

    public bool RedoStep()
    {
        if (_dragging || _redo.Count == 0) return false;
        _undo.Add(Current);
        State s = _redo[^1];
        _redo.RemoveAt(_redo.Count - 1);
        Restore(s);
        return true;
    }

    // ───────────────────────── commands without a pointer ─────────────────────────

    /// <summary>Mirror around the pivot, along the box's own axis (so a rotated box flips along its own edge).</summary>
    public void Flip(bool horizontal)
    {
        if (_dragging) return;
        PushStep(Current);
        Affine2 flip = horizontal ? Affine2.Scale(-1, 1, _pivot.X, _pivot.Y) : Affine2.Scale(1, -1, _pivot.X, _pivot.Y);
        _layer.Matrix = flip.Then(Matrix);
    }

    /// <summary>Sets scale / rotation / shear from the options bar. The pivot stays exactly where it is on the canvas.</summary>
    public bool SetParts(AffineParts parts)
    {
        if (_dragging) return false;
        if (Math.Abs(parts.ScaleX) < FreeTransformMath.MinScale || Math.Abs(parts.ScaleY) < FreeTransformMath.MinScale ||
            !double.IsFinite(parts.RotationDegrees) || !double.IsFinite(parts.Shear)) return false;

        (double cx, double cy) = PivotCanvas;
        Affine2 linear = parts.ToLinear();
        (double lx, double ly) = linear.Apply(_pivot.X, _pivot.Y);
        PushStep(Current);
        _layer.Matrix = linear with { E = cx - lx, F = cy - ly };
        return true;
    }

    /// <summary>Lesson 41: coming back from Distort / Perspective / Warp with a quad that is a parallelogram. One step, so Ctrl+Z goes back.</summary>
    public bool ReplaceMatrix(Affine2 matrix)
    {
        if (_dragging || !matrix.IsFinite || !matrix.TryInvert(out _)) return false;
        PushStep(Current);
        _layer.Matrix = matrix;
        return true;
    }

    /// <summary>Moves the whole box so that its pivot lands on (x, y) — the X/Y fields of the options bar.</summary>
    public void MovePivotTo(double x, double y)
    {
        if (_dragging) return;
        (double cx, double cy) = PivotCanvas;
        PushStep(Current);
        _layer.Matrix = Matrix.Then(Affine2.Translation(x - cx, y - cy));
    }

    // ───────────────────────── end of the session ─────────────────────────

    /// <summary>Enter. Writes the pixels once (one document undo step); false when nothing would change.</summary>
    public bool Commit(UndoStack history, SelectionState? selection = null)
    {
        if (_dragging) PointerUp();
        _layer.Mode = _finalMode;
        return _layer.Commit(history, selection, "Free Transform");
    }

    /// <summary>Esc. The layer was never touched, so only the session state is reset.</summary>
    public void Cancel()
    {
        _dragging = false;
        _layer.Matrix = Affine2.Identity;
        _layer.Mode = _finalMode;
        _undo.Clear();
        _redo.Clear();
        _pivot = (Box.X + Box.Width / 2.0, Box.Y + Box.Height / 2.0);
        _layer.Cancel();
    }
}

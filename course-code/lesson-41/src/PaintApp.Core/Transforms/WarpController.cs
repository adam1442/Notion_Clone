using PaintApp.Core.Geometry;

namespace PaintApp.Core.Transforms;

public enum WarpHitKind
{
    None,

    /// <summary>One of the 16 control points (I, J are its column and row).</summary>
    Control,

    /// <summary>Inside the surface but not on a point: the whole net moves.</summary>
    Body,
}

public readonly record struct WarpHit(WarpHitKind Kind, int I = 0, int J = 0);

/// <summary>
/// The interactive side of Warp (lesson 41, our design): drag one of the 16 control points, or drag inside the surface to move all of
/// them. A warp may fold over itself (that is a creative choice, not an error), so unlike <see cref="QuadController"/> every finite
/// position is accepted.
/// </summary>
public sealed class WarpController
{
    private readonly List<WarpGrid> _undo = [];
    private readonly List<WarpGrid> _redo = [];
    private WarpGrid _current;
    private bool _dragging;
    private WarpGrid _dragStart;
    private (double X, double Y) _from;
    private WarpHit _active;

    public WarpController(PixelRect box, WarpGrid start)
    {
        Box = box;
        Original = WarpGrid.FromQuad(Quad.FromRect(box));
        _current = start;
        _dragStart = start;
    }

    public PixelRect Box { get; }

    /// <summary>The untouched grid over the box.</summary>
    public WarpGrid Original { get; }

    public WarpGrid Current => _current;

    public bool HasChanged => !_current.Equals(Original);

    public bool IsDragging => _dragging;

    public WarpHit Active => _active;

    public bool CanUndoStep => _undo.Count > 0;

    public bool CanRedoStep => _redo.Count > 0;

    public MeshWarp CreateWarp() => new(_current, !HasChanged);

    public IReadOnlyList<(double X, double Y)> ControlPoints()
    {
        var list = new List<(double X, double Y)>(WarpGrid.Size * WarpGrid.Size);
        for (int j = 0; j < WarpGrid.Size; j++)
            for (int i = 0; i < WarpGrid.Size; i++) list.Add(_current[i, j]);
        return list;
    }

    public WarpHit HitTest(double x, double y, double zoom)
    {
        double r = FreeTransformController.HandleRadiusPx / Math.Max(zoom, 1e-6);
        double best = double.MaxValue;
        WarpHit hit = new(WarpHitKind.None);
        for (int j = 0; j < WarpGrid.Size; j++)
        {
            for (int i = 0; i < WarpGrid.Size; i++)
            {
                double d = QuadMath.Distance(_current[i, j], (x, y));
                if (d <= r && d < best)
                {
                    best = d;
                    hit = new WarpHit(WarpHitKind.Control, i, j);
                }
            }
        }

        if (hit.Kind != WarpHitKind.None) return hit;
        return _current.Contains(x, y) ? new WarpHit(WarpHitKind.Body) : hit;
    }

    public bool PointerDown(double x, double y, double zoom)
    {
        if (_dragging) return false;
        WarpHit hit = HitTest(x, y, zoom);
        if (hit.Kind == WarpHitKind.None) return false;

        _active = hit;
        _dragging = true;
        _dragStart = _current;
        _from = (x, y);
        return true;
    }

    public void PointerMove(double x, double y, TransformModifiers mods)
    {
        if (!_dragging) return;
        (double dx, double dy) = QuadMath.Delta(_from, (x, y), mods.HasFlag(TransformModifiers.Shift));
        WarpGrid candidate = _active.Kind == WarpHitKind.Control
            ? _dragStart.With(_active.I, _active.J, (_dragStart[_active.I, _active.J].X + dx, _dragStart[_active.I, _active.J].Y + dy))
            : _dragStart.Offset(dx, dy);
        if (candidate.IsFinite) _current = candidate;
    }

    public bool PointerUp()
    {
        if (!_dragging) return false;
        _dragging = false;
        _active = new WarpHit(WarpHitKind.None);
        bool changed = !_current.Equals(_dragStart);
        if (changed) PushStep(_dragStart);
        return changed;
    }

    public void CancelDrag()
    {
        if (!_dragging) return;
        _dragging = false;
        _current = _dragStart;
        _active = new WarpHit(WarpHitKind.None);
    }

    private void PushStep(WarpGrid before)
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

    public bool Nudge(double dx, double dy)
    {
        if (_dragging) return false;
        WarpGrid moved = _current.Offset(dx, dy);
        if (!moved.IsFinite) return false;
        PushStep(_current);
        _current = moved;
        return true;
    }

    public bool Reset()
    {
        if (_dragging || !HasChanged) return false;
        PushStep(_current);
        _current = Original;
        return true;
    }
}

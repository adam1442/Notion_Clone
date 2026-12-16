using System.Numerics;

namespace PaintApp.Core.Vector;

public enum PenResult
{
    Ignored,
    AnchorAdded,

    /// <summary>The click landed on the first anchor: the path is closed. Call <see cref="PenTool.Finish"/>.</summary>
    Closed,
}

/// <summary>
/// The pen tool as a pure state machine (no UI, no timers): feed it pointer positions in canvas pixels.
///   press            → a new corner anchor at that point (a click without moving stays a corner);
///   press + drag     → the same anchor becomes smooth: out-handle = pointer − anchor, in-handle = the opposite (symmetric);
///   press on first anchor (with ≥ 2 anchors) → the path is closed.
/// <see cref="Finish"/> returns the path and resets the tool; <see cref="Cancel"/> just resets it.
/// </summary>
public sealed class PenTool(float closeRadius = 6f, float dragThreshold = 2f)
{
    private AnchorPath _path = AnchorPath.Empty;
    private bool _dragging;
    private bool _closed;

    public AnchorPath Current => _path;

    public bool IsClosed => _closed;

    public PenResult PointerDown(Vector2 p)
    {
        if (!Finite(p) || _closed) return PenResult.Ignored;

        if (_path.Count >= 2 && (p - _path.Anchors[0].Position).Length() <= closeRadius)
        {
            _path = _path.WithClosed(true);
            _closed = true;
            _dragging = false;
            return PenResult.Closed;
        }

        _path = _path.Add(new Anchor(p, Vector2.Zero, Vector2.Zero));
        _dragging = true;
        return PenResult.AnchorAdded;
    }

    public void PointerDrag(Vector2 p)
    {
        if (!_dragging || !Finite(p) || _path.Count == 0) return;
        int last = _path.Count - 1;
        Anchor a = _path.Anchors[last];
        Vector2 offset = p - a.Position;
        // Tiny movements (a shaky click) must not turn a click into a curve.
        _path = offset.Length() < dragThreshold
            ? _path.Replace(last, a with { HandleIn = Vector2.Zero, HandleOut = Vector2.Zero, Kind = AnchorKind.Corner })
            : _path.Replace(last, a with { HandleIn = -offset, HandleOut = offset, Kind = AnchorKind.Smooth });
    }

    public void PointerUp() => _dragging = false;

    /// <summary>The path drawn so far plus a straight "rubber band" to the cursor (for display only; the tool state is not changed).</summary>
    public VectorPath Preview(Vector2 cursor)
    {
        if (_closed || !Finite(cursor) || _path.Count == 0) return _path.ToVectorPath();
        return _path.Add(Anchor.Corner(cursor.X, cursor.Y)).ToVectorPath();
    }

    /// <summary>Backspace while drawing: removes the newest anchor (the path may become empty). Does nothing on a closed path.</summary>
    public void RemoveLast()
    {
        if (_closed || _path.Count == 0) return;
        _path = new AnchorPath(_path.Anchors.Take(_path.Count - 1), false);
        _dragging = false;
    }

    /// <summary>Returns the finished path (open or closed) or null when fewer than two anchors exist; the tool is reset either way.</summary>
    public AnchorPath? Finish()
    {
        AnchorPath? result = _path.Count >= 2 ? _path : null;
        Cancel();
        return result;
    }

    public void Cancel()
    {
        _path = AnchorPath.Empty;
        _dragging = false;
        _closed = false;
    }

    private static bool Finite(Vector2 v) => float.IsFinite(v.X) && float.IsFinite(v.Y);
}

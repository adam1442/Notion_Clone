using System.Numerics;

namespace PaintApp.Core.Brushes.Assist;

public enum AxisHandle
{
    None,
    Center,
    Rotate,
}

/// <summary>
/// Moves and turns the mirror axis with the pointer (our design). Two handles: the CENTER (drag = move the axis) and a ROTATE knob on the
/// mirror line, <see cref="RotateArmPx"/> screen pixels from the center (drag = turn the line; Shift snaps to 15°).
/// The knob exists only for kinds that have a line angle (<see cref="SymmetryKind.Line"/>, <see cref="SymmetryKind.Kaleidoscope"/>).
/// Like the free transform, every drag is a pure function of "where it started" and "where the pointer is now".
/// </summary>
public sealed class SymmetryAxisEditor(StrokeAssist assist)
{
    public const float HandleRadiusPx = 8f;
    public const float RotateArmPx = 64f;

    private AxisHandle _active;
    private Vector2 _startAxis, _startPointer;
    private float _startAngle;

    public bool IsDragging => _active != AxisHandle.None;

    public static bool HasAngle(SymmetryKind kind) => kind is SymmetryKind.Line or SymmetryKind.Kaleidoscope;

    public static bool HasCenter(SymmetryKind kind) => kind != SymmetryKind.None;

    public Vector2 RotateKnob(float zoom) =>
        assist.Axis + SymmetryGuides.Direction(assist.AxisAngleDegrees * MathF.PI / 180f) * (RotateArmPx / MathF.Max(zoom, 1e-6f));

    public AxisHandle HitTest(Vector2 point, float zoom)
    {
        if (!HasCenter(assist.Symmetry)) return AxisHandle.None;
        float r = HandleRadiusPx / MathF.Max(zoom, 1e-6f);
        if (HasAngle(assist.Symmetry) && Vector2.Distance(point, RotateKnob(zoom)) <= r) return AxisHandle.Rotate;   // the knob wins when the arm is short
        return Vector2.Distance(point, assist.Axis) <= r ? AxisHandle.Center : AxisHandle.None;
    }

    public bool Begin(Vector2 point, float zoom)
    {
        if (IsDragging) return false;
        _active = HitTest(point, zoom);
        _startAxis = assist.Axis;
        _startAngle = assist.AxisAngleDegrees;
        _startPointer = point;
        return _active != AxisHandle.None;
    }

    public void Drag(Vector2 point, bool shift)
    {
        switch (_active)
        {
            case AxisHandle.Center:
                assist.Axis = _startAxis + (point - _startPointer);
                break;
            case AxisHandle.Rotate:
                Vector2 d = point - assist.Axis;
                if (d.LengthSquared() < 1e-6f) return;
                float degrees = MathF.Atan2(d.Y, d.X) * 180f / MathF.PI;
                if (shift) degrees = MathF.Round(degrees / 15f) * 15f;
                assist.AxisAngleDegrees = degrees;      // the setter folds it into [0, 180)
                break;
        }
    }

    public void End() => _active = AxisHandle.None;

    /// <summary>Esc during the drag: back to where it was.</summary>
    public void Cancel()
    {
        if (_active == AxisHandle.Center) assist.Axis = _startAxis;
        else if (_active == AxisHandle.Rotate) assist.AxisAngleDegrees = _startAngle;
        _active = AxisHandle.None;
    }
}

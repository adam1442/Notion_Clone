using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Brushes.Assist;

public enum MirrorCursor
{
    None,
    Move,
    Rotate,
}

/// <summary>What the window draws for the mirror, in canvas coordinates. <see cref="Center"/>/<see cref="Knob"/> are null when there is nothing to show.</summary>
public sealed record MirrorOverlay(IReadOnlyList<GuideSegment> Guides, Vector2? Center, Vector2? Knob, bool Draggable);

/// <summary>
/// The pointer side of the mirror (lesson 32c, our design): guides, and dragging the center and the rotate knob. It owns no pixels and no WPF.
/// The axis can only be grabbed while <see cref="EditAxis"/> is on — otherwise a paint stroke that begins on top of the dot would move the
/// mirror instead of painting. <see cref="SymmetryAxisEditor"/> (lesson 30) does the dragging; this class adds the gate and the drawing data.
/// </summary>
public sealed class MirrorController(StrokeAssist assist)
{
    private readonly SymmetryAxisEditor _editor = new(assist);
    private bool _editAxis;

    public StrokeAssist Assist => assist;

    public bool EditAxis
    {
        get => _editAxis;
        set
        {
            if (!value) Cancel();
            _editAxis = value;
        }
    }

    public bool IsDragging => _editor.IsDragging;

    public bool PointerDown(Vector2 canvas, float zoom) => _editAxis && _editor.Begin(canvas, zoom);

    public void PointerMove(Vector2 canvas, bool shift)
    {
        if (_editor.IsDragging) _editor.Drag(canvas, shift);
    }

    public void PointerUp() => _editor.End();

    /// <summary>Esc during the drag: the axis goes back to where it was.</summary>
    public void Cancel() => _editor.Cancel();

    public MirrorCursor CursorAt(Vector2 canvas, float zoom)
    {
        if (!_editAxis) return MirrorCursor.None;
        return _editor.HitTest(canvas, zoom) switch
        {
            AxisHandle.Center => MirrorCursor.Move,
            AxisHandle.Rotate => MirrorCursor.Rotate,
            _ => MirrorCursor.None,
        };
    }

    public MirrorOverlay Overlay(PixelRect view, float zoom)
    {
        if (assist.Symmetry == SymmetryKind.None) return new MirrorOverlay([], null, null, false);
        Vector2? knob = SymmetryAxisEditor.HasAngle(assist.Symmetry) ? _editor.RotateKnob(zoom) : null;
        return new MirrorOverlay(SymmetryGuides.Lines(assist, view), assist.Axis, knob, _editAxis);
    }
}

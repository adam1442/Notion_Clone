using System.Numerics;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using PaintApp.Core.Vector;

namespace PaintApp.Wpf;

/// <summary>Lesson 28: selecting and editing live vector objects (handles, rotate, anchors). COMPILED, NOT RUN on Windows.</summary>
public partial class MainWindow
{
    private VectorEditController _edit = null!;

    private static Cursor CursorFor(EditHit hit) => hit.Part switch
    {
        EditPart.ScaleTL or EditPart.ScaleBR => Cursors.SizeNWSE,
        EditPart.ScaleTR or EditPart.ScaleBL => Cursors.SizeNESW,
        EditPart.ScaleT or EditPart.ScaleB => Cursors.SizeNS,
        EditPart.ScaleL or EditPart.ScaleR => Cursors.SizeWE,
        EditPart.Rotate => Cursors.Cross,
        EditPart.Anchor or EditPart.HandleIn or EditPart.HandleOut => Cursors.Hand,
        _ => Cursors.Arrow,
    };

    /// <summary>Double-click: in object mode it starts point editing; in point mode it adds an anchor on the outline or toggles corner/smooth on an anchor.</summary>
    private bool HandleEditDoubleClick(Point screen)
    {
        Vector2 canvas = ToCanvas(screen);
        if (_edit.NodeMode)
        {
            if (!_edit.ToggleAnchorAt(canvas, _view.Zoom) && !_edit.InsertAnchorAt(canvas, _view.Zoom)) _edit.ExitNodeMode();
        }
        else if (_edit.SelectedId is not null)
        {
            if (!_edit.EnterNodeMode()) Status("This shape has several sub-paths; its points cannot be edited yet.");
        }

        RedrawOverlay();
        return true;
    }

    private bool HandleEditKey(KeyEventArgs e)
    {
        if (_edit.SelectedId is null) return false;
        bool shift = Keyboard.Modifiers.HasFlag(ModifierKeys.Shift);
        float step = shift ? 10f : 1f;
        switch (e.Key)
        {
            case Key.Delete or Key.Back: _edit.DeleteSelection(); break;
            case Key.Enter or Key.Return:
                if (_edit.NodeMode) _edit.ExitNodeMode();
                else if (!_edit.EnterNodeMode()) Status("This shape has several sub-paths; its points cannot be edited yet.");
                break;
            case Key.Escape:
                if (_edit.IsDragging) _edit.CancelDrag();
                else if (_edit.NodeMode) _edit.ExitNodeMode();
                else _edit.Deselect();
                break;
            case Key.Left: _edit.Nudge(new Vector2(-step, 0)); break;
            case Key.Right: _edit.Nudge(new Vector2(step, 0)); break;
            case Key.Up: _edit.Nudge(new Vector2(0, -step)); break;
            case Key.Down: _edit.Nudge(new Vector2(0, step)); break;
            default: return false;
        }

        e.Handled = true;
        RedrawOverlay();
        return true;
    }

    private void DrawEditHandles()
    {
        EditOverlay? ov = _edit.GetOverlay(_view.Zoom);
        if (ov is null) return;
        Brush blue = Solid(32, 144, 255);

        if (!ov.NodeMode)
        {
            var box = new Polygon { Stroke = blue, StrokeThickness = 1, StrokeDashArray = [4, 3], IsHitTestVisible = false };
            foreach (Vector2 c in ov.Box) box.Points.Add(ToScreen(c));
            Overlay.Children.Add(box);

            Point stem = ToScreen(ov.RotateStem), knob = ToScreen(ov.RotateHandle);
            Overlay.Children.Add(new Line { X1 = stem.X, Y1 = stem.Y, X2 = knob.X, Y2 = knob.Y, Stroke = blue, StrokeThickness = 1, IsHitTestVisible = false });
            foreach ((EditPart _, Vector2 pos) in ov.ScaleHandles) AddSquare(ToScreen(pos), 4.5, false);
            AddSquare(knob, 5, true, filled: true);
            return;
        }

        foreach (NodeView n in ov.Nodes)
        {
            Point at = ToScreen(n.Position);
            foreach (Vector2? h in new[] { n.HandleIn, n.HandleOut })
            {
                if (h is not { } handle) continue;
                Point to = ToScreen(handle);
                Overlay.Children.Add(new Line { X1 = at.X, Y1 = at.Y, X2 = to.X, Y2 = to.Y, Stroke = blue, StrokeThickness = 1, IsHitTestVisible = false });
                AddSquare(to, 3.5, true, filled: true);
            }

            AddSquare(at, 4.5, false, filled: n.Selected);
        }
    }
}

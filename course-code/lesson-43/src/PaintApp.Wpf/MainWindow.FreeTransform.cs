using System.Numerics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using PaintApp.Core.App;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Transforms;

namespace PaintApp.Wpf;

/// <summary>
/// Ctrl+T on the canvas (lesson 32b). Compiled on Linux, never run. The window owns ONE <see cref="TransformSession"/> per Ctrl+T and does
/// only three jobs: route the pointer and the keys into it, refresh the rectangle it returns, and draw the handles it describes.
/// Every rule (what a handle does, what the preview writes, how Cancel restores) is in Core and is tested there.
/// </summary>
public partial class MainWindow
{
    private const double HandleDrawPx = 8;

    private TransformSession? _ft;
    private Guid _ftLayerId;
    private ToolKind _toolBeforeTransform = ToolKind.Brush;
    private Vector2? _ftPointer;          // the newest pointer position of the running drag; applied once per frame (OnFrame)

    private void WireTransform()
    {
        FreeTransformPanelView.PartsEdited += parts =>
        {
            if (_ft is null) return;
            if (_ft.TrySetParts(parts, out PixelRect dirty)) AfterTransformChange(dirty);
            else RejectTransformInput();
        };
        FreeTransformPanelView.PivotEdited += (x, y) =>
        {
            if (_ft is not null) AfterTransformChange(_ft.SetPivotCanvas(x, y));
        };
        FreeTransformPanelView.FlipRequested += horizontal =>
        {
            if (_ft is not null) AfterTransformChange(_ft.Flip(horizontal));
        };
        FreeTransformPanelView.ModeChanged += mode =>
        {
            if (_ft is not null) AfterTransformChange(_ft.SetMode(mode));
        };
        FreeTransformPanelView.KindChanged += kind =>
        {
            if (_ft is null) return;
            if (_ft.SetKind(kind, out PixelRect dirty))
            {
                AfterTransformChange(dirty);
                return;
            }

            // The rules live in TransformSession.SetKind (tested): a trapezoid has no affine matrix and a bent warp is not four corners.
            FreeTransformPanelView.ShowKind(_ft.Kind);
            Status($"Cannot switch to {kind}: the shape is a trapezoid or a bent warp. Press \"Reset shape\" (or Ctrl+Z) first.");
        };
        FreeTransformPanelView.ResetShapeRequested += () =>
        {
            if (_ft is not null) AfterTransformChange(_ft.ResetShape());
        };
        FreeTransformPanelView.Rejected += RejectTransformInput;
        FreeTransformPanelView.CommitRequested += CommitTransform;
        FreeTransformPanelView.CancelRequested += () =>
        {
            CancelTransform();
            Status("Transform cancelled.");
            LeaveTransformTool();
        };
    }

    private void OnBeginTransform(object sender, RoutedEventArgs e) => SelectTool(ToolKind.Transform);

    // ---------- session life ----------

    private void BeginTransform()
    {
        if (_ft is { IsOpen: true }) return;                 // Ctrl+T while the handles are already visible
        if (ActiveLayer() is not { } layer || layer.Locked)
        {
            Status("Select an unlocked layer to transform.");
            LeaveTransformTool();
            return;
        }

        _ft = TransformSession.Begin(layer.Surface, SurfaceRowOrder.TopFirst, _selection.Current, FreeTransformPanelView.Mode);
        if (_ft is null)
        {
            Status("Nothing to transform (the selection is empty).");
            LeaveTransformTool();
            return;
        }

        _ftLayerId = layer.Id;
        _ftPointer = null;
        Tabs.SelectedItem = TransformTab;
        HintText.Text = "Drag the handles. Enter applies, Esc cancels, arrow keys nudge.";
        SyncTransformPanel();
        RedrawOverlay();
        Status((_ft.Kind == TransformKind.Free ? "Free Transform: " : "") + _ft.Describe());
    }

    private void CommitTransform()
    {
        if (_ft is not { } session) return;
        _ft = null;                                           // before the history event: the overlay must not draw a closed session
        _ftPointer = null;
        if (_drag == Drag.Transform) _drag = Drag.None;

        bool changed = false;
        PixelRect dirty = PixelRect.Empty;
        Quiet(() => changed = session.Commit(_session.History, _selection, out dirty));   // ONE undo step; we refresh the rectangle ourselves
        RefreshRect(dirty);
        LayerPanelView.Refresh();
        Status(changed ? "Transform applied." : "Nothing to apply: the box was not changed.");
        LeaveTransformTool();
    }

    private void CancelTransform()
    {
        if (_ft is not { } session) return;
        _ft = null;
        _ftPointer = null;
        if (_drag == Drag.Transform) _drag = Drag.None;
        PixelRect dirty = session.Cancel();                   // the original pixels are back, byte for byte
        if (!_ready || _session is null) return;
        RefreshRect(dirty);
        RedrawOverlay();
    }

    /// <summary>Save, Export and layer changes must never see preview pixels: an open session is applied first.</summary>
    private void CommitOpenTransform()
    {
        if (_ft is not null) CommitTransform();
    }

    private void LeaveTransformTool()
    {
        if (_tool == ToolKind.Transform) SelectTool(_toolBeforeTransform == ToolKind.Transform ? ToolKind.Brush : _toolBeforeTransform);
    }

    private void OnActiveLayerChanged()
    {
        if (_ft is not null && ActiveLayer()?.Id != _ftLayerId) CommitTransform();   // the session belongs to the layer it lifted from
        UpdateChrome();
    }

    private void TransformUndoStep()
    {
        if (_ft is null) return;
        AfterTransformChange(_ft.UndoStep());
    }

    private void TransformRedoStep()
    {
        if (_ft is null) return;
        AfterTransformChange(_ft.RedoStep());
    }

    // ---------- pointer ----------

    private bool TransformPointerDown(Vector2 canvas)
    {
        if (_ft is null) return false;
        if (!_ft.PointerDown(canvas.X, canvas.Y, _view.Zoom))
        {
            Status("Click the box or a handle. Enter applies, Esc cancels.");
            return false;
        }

        _drag = Drag.Transform;
        _ftPointer = canvas;
        return true;
    }

    private void TransformPointerMove(Vector2 canvas)
    {
        if (_ft is null) return;
        if (_drag == Drag.Transform) _ftPointer = canvas;      // applied in OnFrame: at most one re-render per frame, whatever the mouse rate
        else ViewHost.Cursor = CursorOf(_ft.CursorAt(canvas.X, canvas.Y, _view.Zoom));
    }

    private void FlushTransformDrag()
    {
        if (_ft is null || _ftPointer is not { } p) return;
        _ftPointer = null;
        AfterTransformChange(_ft.PointerMove(p.X, p.Y, TransformMods()));
    }

    private void FinishTransformDrag(Vector2? last)
    {
        if (_ft is null) return;
        if (last is { } l) _ftPointer = l;
        FlushTransformDrag();
        AfterTransformChange(_ft.PointerUp());                 // one more render with the user's resampling mode
        _drag = Drag.None;
    }

    private static TransformModifiers TransformMods()
    {
        ModifierKeys keys = Keyboard.Modifiers;
        TransformModifiers mods = TransformModifiers.None;
        if (keys.HasFlag(ModifierKeys.Shift)) mods |= TransformModifiers.Shift;
        if (keys.HasFlag(ModifierKeys.Alt)) mods |= TransformModifiers.Alt;
        if (keys.HasFlag(ModifierKeys.Control)) mods |= TransformModifiers.Ctrl;
        return mods;
    }

    private static Cursor CursorOf(TransformCursor cursor) => cursor switch
    {
        TransformCursor.Move => Cursors.SizeAll,
        TransformCursor.Rotate => Cursors.UpArrow,             // a real rotate cursor needs a .cur resource (debt)
        TransformCursor.Pivot => Cursors.Cross,
        TransformCursor.ResizeEastWest => Cursors.SizeWE,
        TransformCursor.ResizeNorthSouth => Cursors.SizeNS,
        TransformCursor.ResizeNorthwestSoutheast => Cursors.SizeNWSE,
        TransformCursor.ResizeNortheastSouthwest => Cursors.SizeNESW,
        _ => Cursors.Arrow,
    };

    // ---------- keys ----------

    /// <summary>Enter / Esc / arrows / Ctrl+Z while the handles are visible. Returns true when the key was used.</summary>
    private bool HandleTransformKey(KeyEventArgs e)
    {
        if (_ft is not { IsOpen: true } session) return false;
        bool ctrl = Keyboard.Modifiers.HasFlag(ModifierKeys.Control);
        bool shift = Keyboard.Modifiers.HasFlag(ModifierKeys.Shift);
        int step = shift ? 10 : 1;

        switch (e.Key)
        {
            case Key.Enter or Key.Return:
                CommitTransform();
                break;
            case Key.Escape when session.IsDragging:
                _drag = Drag.None;
                _ftPointer = null;
                AfterTransformChange(session.CancelDrag());
                ViewHost.ReleaseMouseCapture();
                break;
            case Key.Escape:
                CancelTransform();
                Status("Transform cancelled.");
                LeaveTransformTool();
                break;
            case Key.Left when !ctrl: AfterTransformChange(session.Nudge(-step, 0)); break;
            case Key.Right when !ctrl: AfterTransformChange(session.Nudge(step, 0)); break;
            case Key.Up when !ctrl: AfterTransformChange(session.Nudge(0, -step)); break;
            case Key.Down when !ctrl: AfterTransformChange(session.Nudge(0, step)); break;
            case Key.Z when ctrl && shift: TransformRedoStep(); break;
            case Key.Z when ctrl: TransformUndoStep(); break;
            case Key.Y when ctrl: TransformRedoStep(); break;
            case Key.T when ctrl: break;                        // already transforming
            default: return false;
        }

        e.Handled = true;
        return true;
    }

    // ---------- feedback ----------

    private void AfterTransformChange(PixelRect dirty)
    {
        RefreshRect(dirty);
        SyncTransformPanel();
        if (_ft is not null) Status((_ft.Kind == TransformKind.Free ? "Free Transform: " : "") + _ft.Describe());
        RedrawOverlay();
    }

    private void SyncTransformPanel()
    {
        if (_ft is null) return;
        AffineParts? parts = _ft.TryGetParts(out AffineParts p) ? p : null;
        FreeTransformPanelView.Show(parts, _ft.PivotCanvas);
        FreeTransformPanelView.ShowKind(_ft.Kind);
    }

    private void RejectTransformInput()
    {
        Status("Those numbers cannot be applied (scale 0.1–100000 %, skew under 85°).");
        SyncTransformPanel();
    }

    // ---------- drawing ----------

    private void DrawFreeTransform()
    {
        if (_ft is not { IsOpen: true } session) return;
        TransformOverlay overlay = session.Overlay(_view.Zoom);

        foreach ((Brush brush, double dash) in new[] { ((Brush)Solid(0, 0, 0), 0d), (Solid(255, 255, 255), 4d) })
        {
            var quad = new Polygon { Stroke = brush, StrokeThickness = 1, StrokeDashArray = dash == 0 ? null : [4, 4], StrokeDashOffset = dash };
            foreach ((double x, double y) in overlay.Quad) quad.Points.Add(ToScreen(new Vector2((float)x, (float)y)));
            Overlay.Children.Add(quad);
        }

        if (overlay.Lines is { } lines)                          // the control net of a warp
        {
            foreach (IReadOnlyList<(double X, double Y)> line in lines)
            {
                var polyline = new Polyline { Stroke = Solid(90, 170, 255), StrokeThickness = 1 };
                foreach ((double x, double y) in line) polyline.Points.Add(ToScreen(new Vector2((float)x, (float)y)));
                Overlay.Children.Add(polyline);
            }
        }

        if (overlay.ControlPoints is { } controls)               // the 16 round handles of a warp
        {
            foreach ((double x, double y) in controls)
            {
                Point c = ToScreen(new Vector2((float)x, (float)y));
                var controlDot = new Ellipse { Width = HandleDrawPx + 2, Height = HandleDrawPx + 2, Fill = Solid(255, 255, 255), Stroke = Solid(20, 20, 20), StrokeThickness = 1 };
                Canvas.SetLeft(controlDot, c.X - (HandleDrawPx + 2) / 2);
                Canvas.SetTop(controlDot, c.Y - (HandleDrawPx + 2) / 2);
                Overlay.Children.Add(controlDot);
            }
        }

        foreach (HandleMark mark in overlay.Handles)
        {
            Point p = ToScreen(new Vector2((float)mark.X, (float)mark.Y));
            var square = new Rectangle { Width = HandleDrawPx, Height = HandleDrawPx, Fill = Solid(255, 255, 255), Stroke = Solid(20, 20, 20), StrokeThickness = 1 };
            Canvas.SetLeft(square, p.X - HandleDrawPx / 2);
            Canvas.SetTop(square, p.Y - HandleDrawPx / 2);
            Overlay.Children.Add(square);
        }

        if (!overlay.ShowPivot) return;                           // Distort, Perspective and Warp have no pivot

        Point pivot = ToScreen(new Vector2((float)overlay.Pivot.X, (float)overlay.Pivot.Y));
        var ring = new Ellipse { Width = 11, Height = 11, Stroke = Solid(20, 20, 20), StrokeThickness = 2 };
        var dot = new Ellipse { Width = 3, Height = 3, Fill = Solid(255, 255, 255) };
        Canvas.SetLeft(ring, pivot.X - 5.5);
        Canvas.SetTop(ring, pivot.Y - 5.5);
        Canvas.SetLeft(dot, pivot.X - 1.5);
        Canvas.SetTop(dot, pivot.Y - 1.5);
        Overlay.Children.Add(ring);
        Overlay.Children.Add(dot);
    }
}

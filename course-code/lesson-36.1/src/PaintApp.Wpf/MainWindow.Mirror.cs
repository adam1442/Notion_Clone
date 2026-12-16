using System.Numerics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using PaintApp.Core.App;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Geometry;

namespace PaintApp.Wpf;

/// <summary>
/// The mirror in the window (lesson 32c). Compiled on Linux, never run. Lesson 15 and 30 made the math; until now NOTHING in the window
/// showed it: <c>AssistPanel</c> was never hosted, and the axis defaulted to the top-left corner. This file hosts the panel, draws the guides,
/// and lets the pointer move the axis while "Edit the axis" is on. All decisions are in <see cref="MirrorController"/> (tested).
/// </summary>
public partial class MainWindow
{
    private MirrorController _mirror = null!;
    private bool _showGuides = true;

    private bool IsPaintTool => _tool is ToolKind.Brush or ToolKind.Eraser or ToolKind.Smudge;

    private void WireMirror()
    {
        StrokeAssist assist = _runner.Assist;
        _mirror = new MirrorController(assist);
        MirrorPanelView.Bind(assist);
        assist.PropertyChanged += (_, _) => RedrawOverlay();           // sliders, presets and drags all end up here: the guides follow

        MirrorPanelView.PresetChosen += preset =>
        {
            if (StrokeBusy) return;
            MirrorSetup.Apply(assist, preset, Doc.Size.Width, Doc.Size.Height);
            Status(preset == MirrorPreset.Off ? "Mirror off." : $"Mirror: {assist.Symmetry}. Every stroke is painted in all copies.");
            RedrawOverlay();
        };
        MirrorPanelView.GuidesChanged += show =>
        {
            _showGuides = show;
            RedrawOverlay();
        };
        MirrorPanelView.EditAxisChanged += on =>
        {
            _mirror.EditAxis = on;
            Status(on ? "Drag the dot to move the mirror, the diamond to turn it. Turn the option off to paint again." : "Mirror axis locked.");
            RedrawOverlay();
        };
        MirrorPanelView.CenterRequested += () =>
        {
            MirrorSetup.CenterOn(assist, Doc.Size.Width, Doc.Size.Height);
            Status("Mirror axis centered.");
        };
    }

    /// <summary>New or opened document: keep the user's mirror but never leave the axis outside the canvas.</summary>
    private void FitMirrorToDocument() => MirrorSetup.FitToCanvas(_runner.Assist, Doc.Size.Width, Doc.Size.Height);

    private bool MirrorPointerDown(Vector2 canvas)
    {
        if (!IsPaintTool || !_mirror.PointerDown(canvas, _view.Zoom)) return false;
        _drag = Drag.Axis;
        return true;
    }

    private void MirrorPointerMove(Vector2 canvas)
    {
        if (_drag == Drag.Axis) _mirror.PointerMove(canvas, Keyboard.Modifiers.HasFlag(ModifierKeys.Shift));
        else if (IsPaintTool && _drag == Drag.None && _mirror.EditAxis)
            ViewHost.Cursor = _mirror.CursorAt(canvas, _view.Zoom) switch
            {
                MirrorCursor.Move => Cursors.SizeAll,
                MirrorCursor.Rotate => Cursors.Hand,
                _ => Cursors.Cross,
            };
    }

    private void MirrorPointerUp()
    {
        _mirror.PointerUp();
        _drag = Drag.None;
    }

    /// <summary>Esc while dragging the axis puts it back.</summary>
    private bool HandleMirrorKey(KeyEventArgs e)
    {
        if (e.Key != Key.Escape || _drag != Drag.Axis) return false;
        _mirror.Cancel();
        _drag = Drag.None;
        ViewHost.ReleaseMouseCapture();
        RedrawOverlay();
        e.Handled = true;
        return true;
    }

    private PixelRect VisibleCanvasRect()
    {
        Vector2 a = ToCanvas(new Point(0, 0)), b = ToCanvas(new Point(ViewHost.ActualWidth, ViewHost.ActualHeight));
        return PixelRect.FromBounds(MathF.Min(a.X, b.X), MathF.Min(a.Y, b.Y), MathF.Max(a.X, b.X), MathF.Max(a.Y, b.Y)).Intersect(FullCanvas);
    }

    private void DrawMirror()
    {
        if (_mirror is null || _runner.Assist.Symmetry == SymmetryKind.None) return;
        if (!(IsPaintTool || _mirror.EditAxis) || !(_showGuides || _mirror.EditAxis)) return;
        PixelRect view = VisibleCanvasRect();
        if (view.IsEmpty) return;

        MirrorOverlay overlay = _mirror.Overlay(view, _view.Zoom);
        foreach (GuideSegment g in overlay.Guides)
        {
            Point a = ToScreen(g.A), b = ToScreen(g.B);
            Overlay.Children.Add(new Line { X1 = a.X, Y1 = a.Y, X2 = b.X, Y2 = b.Y, Stroke = Solid(0, 200, 255), StrokeThickness = 1, StrokeDashArray = [6, 4] });
        }

        if (overlay.Center is not { } center) return;
        Point c = ToScreen(center);
        var dot = new Ellipse { Width = 12, Height = 12, Stroke = Solid(0, 200, 255), StrokeThickness = 2, Fill = overlay.Draggable ? Solid(0, 60, 90) : Brushes.Transparent };
        Canvas.SetLeft(dot, c.X - 6);
        Canvas.SetTop(dot, c.Y - 6);
        Overlay.Children.Add(dot);

        if (overlay.Knob is { } knob && overlay.Draggable)
        {
            Point k = ToScreen(knob);
            Overlay.Children.Add(new Line { X1 = c.X, Y1 = c.Y, X2 = k.X, Y2 = k.Y, Stroke = Solid(0, 200, 255), StrokeThickness = 1 });
            var diamond = new Rectangle { Width = 10, Height = 10, Fill = Solid(255, 255, 255), Stroke = Solid(0, 120, 160), StrokeThickness = 1.5, RenderTransformOrigin = new Point(0.5, 0.5), RenderTransform = new RotateTransform(45) };
            Canvas.SetLeft(diamond, k.X - 5);
            Canvas.SetTop(diamond, k.Y - 5);
            Overlay.Children.Add(diamond);
        }
    }
}

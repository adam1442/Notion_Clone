using System.Numerics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using PaintApp.Core.App;
using System.Windows.Media;
using System.Windows.Shapes;
using PaintApp.Core.Vector;

namespace PaintApp.Wpf;

/// <summary>Lesson 27: the Pen on the canvas, and the live vector layer drawn above the picture. COMPILED, NOT RUN on Windows.</summary>
public partial class MainWindow
{
    private PenCanvasController _pen = null!;
    private Vector2 _penCursor;

    private VectorStyle CurrentShapeStyle(bool line) => new()
    {
        Fill = !line && FillCheck.IsChecked == true ? _colors.Foreground.ToVectorColor() : null,
        Stroke = StrokeCheck.IsChecked == true || line ? (line ? _colors.Foreground : _colors.Background).ToVectorColor() : null,
        StrokeWidth = (float)StrokeWidthSlider.Value,
        Cap = LineCap.Round,
        Join = LineJoin.Round,
    };

    private void FinishPen()
    {
        if (!_pen.IsDrawing) return;
        VectorObject? obj = _pen.Finish(CurrentShapeStyle(line: false));
        Status(obj is null ? "A path needs at least two points." : $"{obj.Name} added (one undo step). It stays editable until you Rasterize, Save or Export.");
        RedrawOverlay();
    }

    /// <summary>Save / Export need pixels: bake the live objects into the active layer first (one undo step).</summary>
    private void BakeVectors()
    {
        CommitOpenTransform();             // lesson 32b: Save / Export must never see the preview pixels of an open Ctrl+T
        FinishPen();
        if (_vector.Scene.Count > 0) OnRasterizeShapes();
    }

    private bool HandleVectorKey(KeyEventArgs e)
    {
        if (_tool == ToolKind.VectorSelect) return HandleEditKey(e);
        if (_tool != ToolKind.Pen || !_pen.IsDrawing) return false;
        switch (e.Key)
        {
            case Key.Enter or Key.Return: FinishPen(); break;
            case Key.Escape: _pen.Cancel(); RedrawOverlay(); Status("Path cancelled."); break;
            case Key.Back or Key.Delete: _pen.RemoveLastAnchor(); RedrawOverlay(); break;
            default: return false;
        }

        e.Handled = true;
        return true;
    }

    private void DrawVectorLayer()
    {
        if (_session is null) return;
        foreach (VectorObject obj in _edit.DisplayObjects())
        {
            if (!obj.IsDrawable) continue;
            Overlay.Children.Add(new System.Windows.Shapes.Path
            {
                Data = VectorOverlay.ToGeometry(obj, _view),
                Fill = VectorOverlay.FillBrush(obj.Style),
                Stroke = VectorOverlay.StrokePen(obj, _view)?.Brush,
                StrokeThickness = VectorOverlay.StrokePen(obj, _view)?.Thickness ?? 0,
                StrokeStartLineCap = VectorOverlay.StrokePen(obj, _view)?.StartLineCap ?? PenLineCap.Flat,
                StrokeEndLineCap = VectorOverlay.StrokePen(obj, _view)?.EndLineCap ?? PenLineCap.Flat,
                StrokeLineJoin = VectorOverlay.StrokePen(obj, _view)?.LineJoin ?? PenLineJoin.Miter,
                StrokeMiterLimit = obj.Style.MiterLimit,
                StrokeDashArray = VectorOverlay.StrokePen(obj, _view)?.DashStyle?.Dashes,
                IsHitTestVisible = false,
            });
        }

        if (_tool == ToolKind.Pen && _pen.IsDrawing) DrawPenInProgress();
        if (_tool == ToolKind.VectorSelect) DrawEditHandles();
    }

    private void DrawPenInProgress()
    {
        var plain = VectorObject.Create("preview", _pen.Preview(_penCursor), new VectorStyle { Fill = null, Stroke = new VectorColor(0x20, 0x90, 0xFF), StrokeWidth = 1f / MathF.Max(_view.Zoom, 0.0001f) });
        Overlay.Children.Add(new System.Windows.Shapes.Path { Data = VectorOverlay.ToGeometry(plain, _view), Stroke = Solid(32, 144, 255), StrokeThickness = 1.5, IsHitTestVisible = false });

        foreach (Anchor a in _pen.Current.Anchors)
        {
            foreach (Vector2 h in new[] { a.HandleIn, a.HandleOut })
            {
                if (h == Vector2.Zero) continue;
                Point from = ToScreen(a.Position), to = ToScreen(a.Position + h);
                Overlay.Children.Add(new Line { X1 = from.X, Y1 = from.Y, X2 = to.X, Y2 = to.Y, Stroke = Solid(32, 144, 255), StrokeThickness = 1 });
                AddSquare(to, 3, true);
            }

            AddSquare(ToScreen(a.Position), 4, false);
        }
    }

    /// <summary>A small handle square centered on <paramref name="center"/> (screen pixels). Round = dot (used for tangent handles).</summary>
    private void AddSquare(Point center, double half, bool round, bool filled = false)
    {
        Shape s = round ? new Ellipse() : new Rectangle();
        s.Width = s.Height = half * 2;
        s.Fill = filled ? Solid(32, 144, 255) : Brushes.White;
        s.Stroke = Solid(32, 144, 255);
        s.StrokeThickness = 1.2;
        Canvas.SetLeft(s, center.X - half);
        Canvas.SetTop(s, center.Y - half);
        s.IsHitTestVisible = false;
        Overlay.Children.Add(s);
    }
}

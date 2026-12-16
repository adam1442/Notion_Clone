using System.Numerics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using Microsoft.Win32;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.Infinite;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;

namespace PaintApp.Wpf;

/// <summary>
/// Lesson 36: the infinite sheet as its own window (code only, no XAML — one less thing to get wrong on a machine we cannot run).
/// It only forwards input to <see cref="InfiniteCanvas"/> and shows the bytes from <see cref="InfiniteCanvas.Render"/>.
///   Left button: paint with the main window's current brush · Middle button, or Space + left: pan · Wheel: zoom at the cursor
///   Esc: cancel the stroke · Ctrl+Z / Ctrl+Y: undo / redo · Home: show all content · Key 1: 100 %
/// NOT RUN on Windows. Debts: mouse pressure is 1 (no stylus), the bitmap ignores display scaling (96 dpi), one layer, no selection.
/// </summary>
public sealed class InfiniteWindow : Window
{
    private readonly InfiniteCanvas _canvas = new();
    private readonly Func<BrushSettings> _brush;
    private readonly Grid _host = new() { ClipToBounds = true, Background = Brushes.White, Focusable = true };
    private readonly Image _image = new() { Stretch = Stretch.None, HorizontalAlignment = HorizontalAlignment.Left, VerticalAlignment = VerticalAlignment.Top };
    private readonly TextBlock _status = new() { Margin = new Thickness(8, 2, 8, 2) };
    private WriteableBitmap? _bitmap;
    private byte[] _buffer = [];
    private bool _dirty = true;
    private bool _panning;
    private bool _space;
    private Point _lastPoint;
    private bool _firstLayout = true;

    public InfiniteWindow(Func<BrushSettings> brush)
    {
        _brush = brush;
        Title = "Infinite canvas (lesson 36)";
        Width = 1100;
        Height = 760;
        Content = BuildLayout();

        _canvas.WorldChanged += _ => _dirty = true;
        _canvas.Invalidated += () => _dirty = true;
        _host.SizeChanged += (_, _) => { _dirty = true; };
        _host.MouseLeftButtonDown += OnLeftDown;
        _host.MouseMove += OnMove;
        _host.MouseLeftButtonUp += OnLeftUp;
        _host.MouseDown += OnOtherDown;
        _host.MouseUp += OnOtherUp;
        _host.MouseWheel += OnWheel;
        PreviewKeyDown += OnKeyDown;
        PreviewKeyUp += (_, e) => { if (e.Key == Key.Space) _space = false; };
        CompositionTarget.Rendering += OnRendering;
        Closed += (_, _) => CompositionTarget.Rendering -= OnRendering;
    }

    private UIElement BuildLayout()
    {
        var bar = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(6) };
        AddButton(bar, "Undo", () => _canvas.Undo());
        AddButton(bar, "Redo", () => _canvas.Redo());
        AddButton(bar, "Show all", ShowAll);
        AddButton(bar, "100%", () => { SetZoomAtCentre(1f); });
        AddButton(bar, "Frame = view", () => { _canvas.Frame = _canvas.Camera.VisibleWorldRect(Viewport()); _dirty = true; });
        AddButton(bar, "No frame", () => { _canvas.Frame = null; _dirty = true; });
        AddButton(bar, "Export content…", () => Export(ExportArea.Content));
        AddButton(bar, "Export frame…", () => Export(ExportArea.Frame));
        AddButton(bar, "Clear", () => { if (!_canvas.IsStroking) _canvas.Clear(); });
        AddButton(bar, "Save sheet…", SaveSheet);
        AddButton(bar, "Open sheet…", OpenSheet);

        _host.Children.Add(_image);
        var dock = new DockPanel();
        DockPanel.SetDock(bar, Dock.Top);
        DockPanel.SetDock(_status, Dock.Bottom);
        dock.Children.Add(bar);
        dock.Children.Add(_status);
        dock.Children.Add(_host);
        return dock;
    }

    private static void AddButton(Panel parent, string text, Action action)
    {
        var button = new Button { Content = text, Margin = new Thickness(0, 0, 6, 0), Padding = new Thickness(10, 3, 10, 3), Focusable = false };
        button.Click += (_, _) => action();
        parent.Children.Add(button);
    }

    private Vector2 Viewport() => new((float)Math.Max(1.0, _host.ActualWidth), (float)Math.Max(1.0, _host.ActualHeight));

    private Vector2 Screen(MouseEventArgs e)
    {
        Point p = e.GetPosition(_host);
        return new Vector2((float)p.X, (float)p.Y);
    }

    private void OnLeftDown(object sender, MouseButtonEventArgs e)
    {
        _host.Focus();
        if (_space) { BeginPan(e); return; }

        Vector2 world = _canvas.Camera.ScreenToWorld(Screen(e));
        StrokeCommitStatus status = _canvas.BeginStroke(_brush(), new StrokePoint(world, 1f), Viewport());
        if (status != StrokeCommitStatus.Committed) { _status.Text = "Cannot paint here: " + status; return; }
        _host.CaptureMouse();
        _dirty = true;
    }

    private void OnMove(object sender, MouseEventArgs e)
    {
        Vector2 screen = Screen(e);
        Vector2 world = _canvas.Camera.ScreenToWorld(screen);
        if (_panning)
        {
            Point p = e.GetPosition(_host);
            _canvas.Camera.Pan(new Vector2((float)(p.X - _lastPoint.X), (float)(p.Y - _lastPoint.Y)));
            _lastPoint = p;
            _dirty = true;
        }
        else if (_canvas.IsStroking)
        {
            _canvas.ExtendStroke([new StrokePoint(world, 1f)]);
        }

        UpdateStatus(world);
    }

    private void OnLeftUp(object sender, MouseButtonEventArgs e)
    {
        if (_panning) { EndPan(); return; }
        if (!_canvas.IsStroking) return;
        _canvas.EndStroke();
        _host.ReleaseMouseCapture();
        _dirty = true;
    }

    private void OnOtherDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton == MouseButton.Middle) BeginPan(e);
    }

    private void OnOtherUp(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton == MouseButton.Middle && _panning) EndPan();
    }

    private void BeginPan(MouseButtonEventArgs e)
    {
        _panning = true;
        _lastPoint = e.GetPosition(_host);
        _host.CaptureMouse();
        _host.Cursor = Cursors.SizeAll;
    }

    private void EndPan()
    {
        _panning = false;
        _host.ReleaseMouseCapture();
        _host.Cursor = Cursors.Arrow;
    }

    private void OnWheel(object sender, MouseWheelEventArgs e)
    {
        if (_canvas.IsStroking) return;                   // the stroke window was chosen for the view at mouse-down
        float factor = e.Delta > 0 ? 1.25f : 0.8f;
        _canvas.Camera.ZoomAt(Screen(e), factor);
        _dirty = true;
    }

    private void OnKeyDown(object sender, KeyEventArgs e)
    {
        bool ctrl = (Keyboard.Modifiers & ModifierKeys.Control) != 0;
        switch (e.Key)
        {
            case Key.Space: _space = true; e.Handled = true; break;
            case Key.Escape when _canvas.IsStroking:
                _canvas.CancelStroke();
                _host.ReleaseMouseCapture();
                _dirty = true;
                e.Handled = true;
                break;
            case Key.Z when ctrl: _canvas.Undo(); e.Handled = true; break;
            case Key.Y when ctrl: _canvas.Redo(); e.Handled = true; break;
            case Key.Home: ShowAll(); e.Handled = true; break;
            case Key.D1 when !ctrl: SetZoomAtCentre(1f); e.Handled = true; break;
        }
    }

    private void SetZoomAtCentre(float zoom)
    {
        if (_canvas.IsStroking) return;
        Vector2 centre = Viewport() * 0.5f;
        _canvas.Camera.ZoomAt(centre, zoom / _canvas.Camera.Zoom);
        _dirty = true;
    }

    private void ShowAll()
    {
        if (_canvas.IsStroking) return;
        PixelRect area = _canvas.AreaOf(ExportArea.ContentAndFrame);
        if (area.IsEmpty) _canvas.Camera.CenterOn(Vector2.Zero, Viewport());
        else _canvas.Camera.Frame(area, Viewport());
        _dirty = true;
    }

    private void OnRendering(object? sender, EventArgs e)
    {
        if (_firstLayout && _host.ActualWidth > 1)
        {
            _firstLayout = false;
            _canvas.Camera.CenterOn(Vector2.Zero, Viewport());     // world (0, 0) in the middle of the sheet
            _dirty = true;
        }

        if (!_dirty) return;
        _dirty = false;

        int w = (int)Math.Max(1.0, Math.Floor(_host.ActualWidth));
        int h = (int)Math.Max(1.0, Math.Floor(_host.ActualHeight));
        if (_bitmap is null || _bitmap.PixelWidth != w || _bitmap.PixelHeight != h)
        {
            _bitmap = new WriteableBitmap(w, h, 96, 96, PixelFormats.Bgra32, null);
            _buffer = new byte[w * h * 4];
            _image.Source = _bitmap;
        }

        _canvas.Render(w, h, _buffer, bgra: true, new Vector3(1f, 1f, 1f));
        _bitmap.WritePixels(new Int32Rect(0, 0, w, h), _buffer, w * 4, 0);
    }

    private void UpdateStatus(Vector2 world)
    {
        PixelRect content = _canvas.ContentBounds();
        _status.Text = $"world ({world.X:0}, {world.Y:0})  zoom {_canvas.Camera.Zoom:P0}  tiles {_canvas.Surface.AllocatedTiles} ({_canvas.Surface.ResidentBytes / 1024} KB)  "
            + $"content {(content.IsEmpty ? "empty" : $"{content.Width}×{content.Height} at ({content.X}, {content.Y})")}  undo {_canvas.History.UndoCount}";
    }

    private void SaveSheet()
    {
        if (_canvas.IsStroking) return;
        var dialog = new SaveFileDialog { Filter = "Infinite sheet|*" + SheetFile.Extension, FileName = "sheet" + SheetFile.Extension };
        if (dialog.ShowDialog(this) != true) return;
        try
        {
            SheetFile.Save(_canvas, dialog.FileName);
            _status.Text = $"Saved {_canvas.Surface.AllocatedTiles} tiles to {dialog.FileName}";
        }
        catch (Exception ex) { MessageBox.Show(this, ex.Message, "Save failed"); }
    }

    private void OpenSheet()
    {
        if (_canvas.IsStroking) return;
        var dialog = new OpenFileDialog { Filter = "Infinite sheet|*" + SheetFile.Extension };
        if (dialog.ShowDialog(this) != true) return;
        try
        {
            _canvas.Load(SheetFile.Open(dialog.FileName));      // all-or-nothing: Read finishes before the canvas is touched
            _status.Text = $"Opened {dialog.FileName}: {_canvas.Surface.AllocatedTiles} tiles";
        }
        catch (Exception ex) when (ex is SheetFormatException or System.IO.IOException or UnauthorizedAccessException)
        {
            MessageBox.Show(this, ex.Message, "Open failed");
        }
    }

    private void Export(ExportArea area)
    {
        byte[]? png = _canvas.ExportPng(area);
        if (png is null)
        {
            MessageBox.Show(this, area == ExportArea.Frame ? "No frame is set. Press \"Frame = view\" first." : "Nothing is painted yet.", "Export");
            return;
        }

        var dialog = new SaveFileDialog { Filter = "PNG image|*.png", FileName = area == ExportArea.Frame ? "frame.png" : "content.png" };
        if (dialog.ShowDialog(this) != true) return;
        try { System.IO.File.WriteAllBytes(dialog.FileName, png); }
        catch (Exception ex) { MessageBox.Show(this, ex.Message, "Export failed"); }
    }
}

using System.Numerics;
using System.Windows;
using System.Windows.Input;
using OpenTK.Wpf;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Threading;
using PaintApp.Rendering;

namespace PaintApp.Wpf;

public partial class MainWindow : Window
{
    private static readonly CanvasSize DocumentSize = new(2048, 1536);

    private readonly ViewTransform _view = new();
    private readonly BrushSettings _brush = new();
    private readonly StrokeInterpolator _stroke = new();
    private readonly DeferredActions _gpu = new();   // work that needs the GL context
    private readonly UndoStack _history = new();

    private BrushSettings _strokeBrush = new();
    private PixelRect _strokeDirty;                  // grows while a stroke is drawn
    private CanvasRenderer? _renderer;
    private BrushRenderer? _brushRenderer;
    private CanvasHistorySurface? _surface;
    private bool _fitRequested = true;

    public MainWindow()
    {
        InitializeComponent();
        _history.Changed += UpdateHistoryButtons;
        GlControl.Start(new GLWpfControlSettings
        {
            MajorVersion = 3,
            MinorVersion = 3,
            RenderContinuously = false,
        });
    }

    // ---------- rendering ----------

    private void OnGlSizeChanged(object sender, SizeChangedEventArgs e)
    {
        _fitRequested = true;
        GlControl.InvalidateVisual();
    }

    private void OnGlRender(TimeSpan delta)
    {
        int width = GlControl.FrameBufferWidth;
        int height = GlControl.FrameBufferHeight;
        if (width <= 0 || height <= 0) return;

        _renderer ??= new CanvasRenderer(DocumentSize);
        _brushRenderer ??= new BrushRenderer();
        _surface ??= new CanvasHistorySurface(_renderer.Canvas);

        if (_fitRequested)
        {
            _view.FitToViewport(new Vector2(width, height), DocumentSize);
            _fitRequested = false;
        }

        _gpu.RunAll(); // draw batches, commit strokes, undo, redo - in the order they were requested

        _renderer.Draw(GlControl.Framebuffer, width, height, _view);
    }

    private void DrawBatch(DabBatch batch)
    {
        if (_renderer is null || _brushRenderer is null) return;

        _brushRenderer.Draw(_renderer.Canvas, batch);
        foreach (Dab dab in batch.Dabs)
            _strokeDirty = _strokeDirty.Union(dab.Bounds);
    }

    private void CommitStroke(string name)
    {
        IHistoryCommand? command = _surface?.CommitStroke(name, _strokeDirty);
        _strokeDirty = PixelRect.Empty;
        if (command is not null) _history.Push(command);
    }

    // ---------- input ----------

    private Vector2 ToCanvas(MouseEventArgs e)
    {
        Point p = e.GetPosition(GlControl);
        double scale = GlControl.ActualWidth > 0 ? GlControl.FrameBufferWidth / GlControl.ActualWidth : 1.0;
        return _view.ScreenToCanvas(new Vector2((float)(p.X * scale), (float)(p.Y * scale)));
    }

    private void ApplyUiToBrush()
    {
        _brush.Diameter = (float)SizeSlider.Value;
        _brush.Hardness = (float)HardnessSlider.Value;
        _brush.Mode = EraseRadio.IsChecked == true ? BrushMode.Erase : BrushMode.Paint;
    }

    private void Enqueue(Action<List<Dab>> produce)
    {
        List<Dab> dabs = [with(capacity: 16)];
        produce(dabs);
        if (dabs.Count == 0) return;

        var batch = new DabBatch(_strokeBrush, dabs);
        _gpu.Enqueue(() => DrawBatch(batch));
        GlControl.InvalidateVisual();
    }

    private void EndStroke()
    {
        if (!_stroke.IsActive) return;

        _stroke.End();
        string name = _strokeBrush.Mode == BrushMode.Erase ? "Erase" : "Brush stroke";
        _gpu.Enqueue(() => CommitStroke(name));
        GlControl.InvalidateVisual();
    }

    private void OnMouseDown(object sender, MouseButtonEventArgs e)
    {
        if (e.ChangedButton != MouseButton.Left) return;

        ApplyUiToBrush();
        _strokeBrush = _brush.Clone();
        GlControl.CaptureMouse();

        Vector2 start = ToCanvas(e);
        Enqueue(dabs => _stroke.Begin(start, _strokeBrush, dabs));
    }

    private void OnMouseMove(object sender, MouseEventArgs e)
    {
        if (!_stroke.IsActive) return;

        Vector2 point = ToCanvas(e);
        Enqueue(dabs => _stroke.Extend(point, _strokeBrush, dabs));
    }

    private void OnMouseUp(object sender, MouseButtonEventArgs e)
    {
        if (!_stroke.IsActive || e.ChangedButton != MouseButton.Left) return;

        Vector2 point = ToCanvas(e);
        Enqueue(dabs => _stroke.Extend(point, _strokeBrush, dabs));
        EndStroke();
        GlControl.ReleaseMouseCapture();
    }

    private void OnLostMouseCapture(object sender, MouseEventArgs e) => EndStroke();

    // ---------- history ----------

    private void RequestUndo()
    {
        if (_stroke.IsActive) return;
        _gpu.Enqueue(() => _history.Undo());
        GlControl.InvalidateVisual();
    }

    private void RequestRedo()
    {
        if (_stroke.IsActive) return;
        _gpu.Enqueue(() => _history.Redo());
        GlControl.InvalidateVisual();
    }

    private void OnUndoClick(object sender, RoutedEventArgs e) => RequestUndo();

    private void OnRedoClick(object sender, RoutedEventArgs e) => RequestRedo();

    private void UpdateHistoryButtons()
    {
        UndoButton.IsEnabled = _history.CanUndo;
        RedoButton.IsEnabled = _history.CanRedo;
    }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        base.OnKeyDown(e);
        if ((Keyboard.Modifiers & ModifierKeys.Control) == 0) return;

        bool shift = (Keyboard.Modifiers & ModifierKeys.Shift) != 0;
        if (e.Key == Key.Z && !shift)
        {
            RequestUndo();
            e.Handled = true;
        }
        else if (e.Key == Key.Y || (e.Key == Key.Z && shift))
        {
            RequestRedo();
            e.Handled = true;
        }
    }
}

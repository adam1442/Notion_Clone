using System.Numerics;
using System.Windows;
using System.Windows.Input;
using OpenTK.Wpf;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Threading;
using PaintApp.Rendering;

namespace PaintApp.Wpf;

public partial class MainWindow : Window
{
    private static readonly CanvasSize DocumentSize = new(2048, 1536);

    private readonly ViewTransform _view = new();
    private readonly BrushSettings _brush = new();
    private readonly StrokeInterpolator _stroke = new();
    private readonly PressureSmoother _smoother = new(0.5f);
    private readonly DeferredActions _gpu = new();
    private readonly UndoStack _history = new();

    private BrushSettings _strokeBrush = new();
    private PixelRect _strokeDirty;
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

        _gpu.RunAll();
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

    // ---------- coordinates ----------

    /// <summary>Device-independent units (WPF) to canvas pixels.</summary>
    private Vector2 ToCanvas(double dipX, double dipY)
    {
        double scale = GlControl.ActualWidth > 0 ? GlControl.FrameBufferWidth / GlControl.ActualWidth : 1.0;
        return _view.ScreenToCanvas(new Vector2((float)(dipX * scale), (float)(dipY * scale)));
    }

    private void ApplyUiToBrush()
    {
        _brush.Diameter = (float)SizeSlider.Value;
        _brush.Hardness = (float)HardnessSlider.Value;
        _brush.Mode = EraseRadio.IsChecked == true ? BrushMode.Erase : BrushMode.Paint;
        _brush.PressureControlsSize = PressureCheck.IsChecked == true;
        _brush.MinSizeFraction = (float)MinSizeSlider.Value;
        _brush.PressureCurve = new PressureCurve((float)GammaSlider.Value);
    }

    // ---------- stroke lifecycle (shared by mouse and stylus) ----------

    private void BeginStroke(StrokePoint first)
    {
        ApplyUiToBrush();
        _strokeBrush = _brush.Clone();
        _smoother.Reset();
        EnqueueDabs(dabs => _stroke.Begin(first, _strokeBrush, dabs));
    }

    private void ExtendStroke(IEnumerable<StrokePoint> points)
    {
        if (!_stroke.IsActive) return;
        EnqueueDabs(dabs =>
        {
            foreach (StrokePoint p in points)
                _stroke.Extend(p, _strokeBrush, dabs);
        });
    }

    private void EnqueueDabs(Action<List<Dab>> produce)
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

    // ---------- mouse ----------

    private StrokePoint MousePoint(MouseEventArgs e)
    {
        Point p = e.GetPosition(GlControl);
        return new StrokePoint(ToCanvas(p.X, p.Y), 1f);
    }

    private void OnMouseDown(object sender, MouseButtonEventArgs e)
    {
        if (e.StylusDevice is not null || e.ChangedButton != MouseButton.Left) return; // promoted from pen/touch
        GlControl.CaptureMouse();
        BeginStroke(MousePoint(e));
    }

    private void OnMouseMove(object sender, MouseEventArgs e)
    {
        if (e.StylusDevice is not null) return;
        ExtendStroke([MousePoint(e)]);
    }

    private void OnMouseUp(object sender, MouseButtonEventArgs e)
    {
        if (e.StylusDevice is not null || !_stroke.IsActive || e.ChangedButton != MouseButton.Left) return;
        ExtendStroke([MousePoint(e)]);
        EndStroke();
        GlControl.ReleaseMouseCapture();
    }

    private void OnLostMouseCapture(object sender, MouseEventArgs e) => EndStroke();

    // ---------- stylus ----------

    private List<StrokePoint> StylusPoints(StylusEventArgs e)
    {
        StylusPointCollection collected = e.GetStylusPoints(GlControl); // all samples since the last event
        var result = new List<StrokePoint>(collected.Count);
        foreach (StylusPoint sp in collected)
            result.Add(new StrokePoint(ToCanvas(sp.X, sp.Y), _smoother.Smooth(sp.PressureFactor)));
        return result;
    }

    private void OnStylusDown(object sender, StylusDownEventArgs e)
    {
        List<StrokePoint> points = StylusPoints(e);
        if (points.Count == 0) return;

        GlControl.CaptureStylus();
        BeginStroke(points[0]);
        ExtendStroke(points.Skip(1));
        e.Handled = true;
    }

    private void OnStylusMove(object sender, StylusEventArgs e)
    {
        if (!_stroke.IsActive) return;
        ExtendStroke(StylusPoints(e));
        e.Handled = true;
    }

    private void OnStylusUp(object sender, StylusEventArgs e)
    {
        if (!_stroke.IsActive) return;
        ExtendStroke(StylusPoints(e));
        EndStroke();
        GlControl.ReleaseStylusCapture();
        e.Handled = true;
    }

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

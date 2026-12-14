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
    private readonly StrokeSession _stroke = new();
    private readonly PressureSmoother _smoother = new(0.5f);
    private readonly DeferredActions _gpu = new();
    private readonly UndoStack _history = new();
    private readonly System.Windows.Threading.DispatcherTimer _hold = new() { Interval = TimeSpan.FromMilliseconds(16) };
    private DateTime _holdLast;

    private BrushSettings _strokeBrush = new();
    private BrushSettings? _previewBrush;            // non-null while a stroke is waiting for its commit
    private PixelRect _strokeDirty;
    private CanvasRenderer? _renderer;
    private StrokePainter? _painter;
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
        _painter ??= new StrokePainter(DocumentSize.Width, DocumentSize.Height);
        _surface ??= new CanvasHistorySurface(_renderer.Canvas);

        if (_fitRequested)
        {
            _view.FitToViewport(new Vector2(width, height), DocumentSize);
            _fitRequested = false;
        }

        _gpu.RunAll();

        StrokePreview? preview = _previewBrush is null ? null : _painter.PreviewFor(_previewBrush);
        _renderer.Draw(GlControl.Framebuffer, width, height, _view, preview);
    }

    private void DrawBatch(DabBatch batch)
    {
        if (_painter is null) return;

        _previewBrush = batch.Brush;
        _painter.DrawDabs(batch);
        foreach (Dab dab in batch.Dabs)
            _strokeDirty = _strokeDirty.Union(dab.Bounds);
    }

    private void CommitStroke(BrushSettings brush)
    {
        if (_painter is null || _renderer is null || _surface is null) return;

        _painter.Commit(_renderer.Canvas, brush, _strokeDirty);                 // 1) canvas changes
        string name = brush.Mode == BrushMode.Erase ? "Erase" : "Brush stroke";
        IHistoryCommand? command = _surface.CommitStroke(name, _strokeDirty);   // 2) history sees before/after

        _strokeDirty = PixelRect.Empty;
        _previewBrush = null;
        if (command is not null) _history.Push(command);
    }

    // ---------- coordinates ----------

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
        _brush.Opacity = (float)OpacitySlider.Value;
        _brush.Flow = (float)FlowSlider.Value;
        _brush.PressureControlsSize = PressureCheck.IsChecked == true;
        _brush.PressureControlsFlow = PressureFlowCheck.IsChecked == true;
        _brush.MinSizeFraction = (float)MinSizeSlider.Value;
        _brush.PressureCurve = new PressureCurve((float)GammaSlider.Value);
    }

    // ---------- stroke lifecycle (shared by mouse and stylus) ----------

    /// <summary>Smoothing and symmetry settings (bind them with <c>AssistPanel.Bind(Assist)</c>).</summary>
    public PaintApp.Core.Brushes.Assist.StrokeAssist Assist => _stroke.Assist;

    private void BeginStroke(StrokePoint first)
    {
        ApplyUiToBrush();
        _strokeBrush = _brush.Clone();
        _smoother.Reset();
        EnqueueDabs(dabs => _stroke.Begin(first, _strokeBrush, dabs));
        _hold.Tick -= OnHoldTick;
        _hold.Tick += OnHoldTick;
        _holdLast = DateTime.UtcNow;
        _hold.Start();
    }

    /// <summary>Build-up: a timer feeds elapsed time to the session; the session decides whether any held dab is due.</summary>
    private void OnHoldTick(object? sender, EventArgs e)
    {
        DateTime now = DateTime.UtcNow;
        float seconds = (float)(now - _holdLast).TotalSeconds;
        _holdLast = now;
        if (!_stroke.IsActive) return;
        EnqueueDabs(dabs => _stroke.Tick(seconds, _strokeBrush, dabs));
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

        _hold.Stop();
        EnqueueDabs(dabs => _stroke.End(_strokeBrush, dabs)); // catch-up dabs must reach the GPU before the commit
        BrushSettings brush = _strokeBrush;
        _gpu.Enqueue(() => CommitStroke(brush));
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
        if (e.StylusDevice is not null || e.ChangedButton != MouseButton.Left) return;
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
        StylusPointCollection collected = e.GetStylusPoints(GlControl);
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

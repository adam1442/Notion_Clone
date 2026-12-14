using System.Numerics;
using System.Windows;
using System.Windows.Input;
using OpenTK.Wpf;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Rendering;

namespace PaintApp.Wpf;

public partial class MainWindow : Window
{
    private static readonly CanvasSize DocumentSize = new(2048, 1536);

    private readonly ViewTransform _view = new();
    private readonly BrushSettings _brush = new();          // what the UI currently says
    private readonly StrokeInterpolator _stroke = new();
    private readonly List<DabBatch> _pending = [];          // produced on input, consumed in Render

    private BrushSettings _strokeBrush = new();             // frozen copy for the active stroke
    private CanvasRenderer? _renderer;
    private BrushRenderer? _brushRenderer;
    private bool _fitRequested = true;

    public MainWindow()
    {
        InitializeComponent();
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

        if (_fitRequested)
        {
            _view.FitToViewport(new Vector2(width, height), DocumentSize);
            _fitRequested = false;
        }

        foreach (DabBatch batch in _pending)
            _brushRenderer.Draw(_renderer.Canvas, batch);
        _pending.Clear();

        _renderer.Draw(GlControl.Framebuffer, width, height, _view);
    }

    // ---------- input ----------

    private Vector2 ToCanvas(MouseEventArgs e)
    {
        Point p = e.GetPosition(GlControl); // device-independent units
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
        List<Dab> dabs = [with(capacity: 16)]; // C# 15 collection expression arguments
        produce(dabs);
        if (dabs.Count == 0) return;

        _pending.Add(new DabBatch(_strokeBrush, dabs));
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
        _stroke.End();
        GlControl.ReleaseMouseCapture();
    }

    private void OnLostMouseCapture(object sender, MouseEventArgs e) => _stroke.End();
}

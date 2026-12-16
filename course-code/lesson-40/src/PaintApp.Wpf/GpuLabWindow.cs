using System.Numerics;
using System.Text;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Wpf;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Gpu;
using PaintApp.Core.Layers;
using PaintApp.Core.Transforms;
using PaintApp.Rendering;
using PaintApp.Rendering.Diagnostics;

namespace PaintApp.Wpf;

/// <summary>
/// Lessons 38-40: Help ▸ GPU lab…, a window made of code (no XAML). It is the ONLY place in the app where OpenGL runs; the canvas of the main window is still CPU (lesson 33).
/// Left: a <see cref="GLWpfControl"/> showing one of three GPU views with zoom (wheel) and pan (drag): the layer-tree + artboard scene (lesson 39, <see cref="GpuTreeCompositor"/> and
/// <see cref="GpuViewRenderer"/>), a free transform (lesson 40, <see cref="GpuTransformRenderer"/>) and a kaleidoscope drawn by instancing (lesson 40, <see cref="BrushRenderer"/> + <see cref="SymmetryCopies"/>).
/// Right: "Run all checks" runs the SAME <see cref="GpuChecks"/> as the unit tests, on YOUR GPU, and prints PASS/FAIL with the largest difference from the CPU reference.
/// NOT RUN on Windows by the author: compiled only. If it fails, the report text is exactly what to send back.
/// </summary>
public sealed class GpuLabWindow : Window
{
    private enum View
    {
        Scene,
        FreeTransform,
        Kaleidoscope,
    }

    private readonly GLWpfControl _gl = new();
    private readonly ComboBox _views = new() { ItemsSource = new[] { "Scene: layers, groups, artboards (39)", "Free transform: rotate + perspective (40)", "Kaleidoscope by instancing (40)" }, SelectedIndex = 0, Margin = new Thickness(0, 0, 0, 6) };
    private readonly Slider _parameter = new() { Minimum = 0, Maximum = 1, Value = 0.35, Margin = new Thickness(0, 0, 0, 6), ToolTip = "Free transform: rotation and perspective. Kaleidoscope: number of segments (2 to 12)." };
    private readonly TextBlock _hint = new() { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 6), Text = "Wheel = zoom, drag = pan. Zoom 2 or more shows exact pixels (nearest)." };
    private readonly TextBox _report = new() { IsReadOnly = true, FontFamily = new FontFamily("Consolas, Courier New"), TextWrapping = TextWrapping.Wrap, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, MinHeight = 220 };
    private readonly Button _run = new() { Content = "Run all checks", Padding = new Thickness(10, 3, 10, 3), Margin = new Thickness(0, 0, 6, 0) };
    private readonly Button _copy = new() { Content = "Copy report", Padding = new Thickness(10, 3, 10, 3) };
    private readonly ViewTransform _view = new();
    private bool _runRequested;
    private bool _fitted;
    private Point? _drag;

    private GpuTreeCompositor? _compositor;
    private GpuViewRenderer? _viewer;
    private GpuTransformRenderer? _transformer;
    private BrushRenderer? _brush;
    private PaintDocument? _scene;
    private RenderTarget? _sceneTarget;
    private RenderTarget? _picture;
    private RenderTarget? _work;
    private string _failure = "";

    private const int WorkWidth = 256;
    private const int WorkHeight = 192;

    public GpuLabWindow()
    {
        Title = "GPU lab (lessons 38-40)";
        Width = 1100;
        Height = 700;
        WindowStartupLocation = WindowStartupLocation.CenterOwner;

        var side = new StackPanel { Margin = new Thickness(8) };
        side.Children.Add(_views);
        side.Children.Add(_parameter);
        side.Children.Add(_hint);
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 0, 0, 6) };
        buttons.Children.Add(_run);
        buttons.Children.Add(_copy);
        side.Children.Add(buttons);
        side.Children.Add(new TextBlock { Text = "GPU checks run on this machine's GPU and compare with the CPU reference:", TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 4) });
        var scroll = new Border { BorderThickness = new Thickness(1), BorderBrush = Brushes.Gray, Child = _report, Height = 420 };
        side.Children.Add(scroll);

        var grid = new Grid();
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(380) });
        Grid.SetColumn(side, 1);
        grid.Children.Add(_gl);
        grid.Children.Add(side);
        Content = grid;

        Loaded += (_, _) => _gl.Start(new GLWpfControlSettings { MajorVersion = 3, MinorVersion = 3, RenderContinuously = true });
        _gl.Render += OnRender;
        _run.Click += (_, _) =>
        {
            _report.Text = "Running… (the window may freeze for a moment)";
            _runRequested = true;
        };
        _copy.Click += (_, _) =>
        {
            if (_report.Text.Length > 0) Clipboard.SetText(_report.Text);
        };
        _views.SelectionChanged += (_, _) => _fitted = false;
        _gl.MouseWheel += OnWheel;
        _gl.MouseLeftButtonDown += (_, e) => { _drag = e.GetPosition(_gl); _gl.CaptureMouse(); };
        _gl.MouseLeftButtonUp += (_, _) => { _drag = null; _gl.ReleaseMouseCapture(); };
        _gl.MouseMove += OnMove;
        Closed += (_, _) => _gl.Render -= OnRender;
    }

    private double PixelScale => _gl.ActualWidth > 0 ? _gl.FrameBufferWidth / _gl.ActualWidth : 1.0;

    private void OnWheel(object sender, MouseWheelEventArgs e)
    {
        Point p = e.GetPosition(_gl);
        var screen = new Vector2((float)(p.X * PixelScale), (float)(p.Y * PixelScale));
        Vector2 canvasPoint = _view.ScreenToCanvas(screen);
        _view.Zoom *= e.Delta > 0 ? 1.15f : 1f / 1.15f;
        _view.Offset = screen - canvasPoint * _view.Zoom;   // the canvas point under the cursor stays under the cursor
    }

    private void OnMove(object sender, MouseEventArgs e)
    {
        if (_drag is not { } last) return;
        Point now = e.GetPosition(_gl);
        _view.Offset += new Vector2((float)((now.X - last.X) * PixelScale), (float)((now.Y - last.Y) * PixelScale));
        _drag = now;
    }

    private void OnRender(TimeSpan delta)
    {
        try
        {
            EnsureResources();
            if (_runRequested)
            {
                _runRequested = false;
                RunChecks();
            }

            DrawFrame();
        }
        catch (Exception e)
        {
            string text = $"{e.GetType().Name}: {e.Message}";
            if (text != _failure)
            {
                _failure = text;
                Dispatcher.BeginInvoke(() => _report.Text = "GPU lab failed to draw:\n" + e);
            }
        }
    }

    private void EnsureResources()
    {
        if (_compositor is not null) return;
        _compositor = new GpuTreeCompositor();
        _viewer = new GpuViewRenderer();
        _transformer = new GpuTransformRenderer();
        _brush = new BrushRenderer();
        _scene = ReferenceScene.Build(new GpuLayerSurfaceFactory(), SurfaceRowOrder.BottomFirst, full: true);
        _sceneTarget = new RenderTarget(ReferenceScene.Width, ReferenceScene.Height);
        _picture = new RenderTarget(WorkWidth, WorkHeight);
        GpuImage.Upload(_picture, TestPattern.Picture(WorkWidth, WorkHeight));
        _work = new RenderTarget(WorkWidth, WorkHeight);
    }

    private void RunChecks()
    {
        var sb = new StringBuilder();
        sb.AppendLine($"GL_RENDERER: {GL.GetString(StringName.Renderer)}");
        sb.AppendLine($"GL_VERSION : {GL.GetString(StringName.Version)}");
        sb.AppendLine();
        int failed = 0;
        foreach (GpuCheckResult result in GpuChecks.RunAll())
        {
            sb.AppendLine(result.ToString());
            if (!result.Passed) failed++;
        }

        sb.AppendLine();
        sb.AppendLine(failed == 0 ? "ALL PASS" : $"{failed} FAILED — copy this report.");
        _report.Text = sb.ToString();
    }

    private void DrawFrame()
    {
        int w = _gl.FrameBufferWidth, h = _gl.FrameBufferHeight;
        if (w <= 0 || h <= 0) return;

        var mode = (View)Math.Max(0, _views.SelectedIndex);
        double t = _parameter.Value;
        (int Texture, int Width, int Height) canvas;
        switch (mode)
        {
            case View.Scene:
                _compositor!.FlattenDocument(_scene!, _sceneTarget!);
                canvas = (_sceneTarget!.Texture, _sceneTarget.Width, _sceneTarget.Height);
                break;
            case View.FreeTransform:
                var forward = Mat3.FromAffine(Affine2.Rotation(t * 90 - 20, WorkWidth / 2.0, WorkHeight / 2.0).Then(Affine2.Scale(0.8, 0.8, WorkWidth / 2.0, WorkHeight / 2.0)));
                var perspective = new Mat3(1, 0, 0, 0, 1, 0, t * 0.003, 0, 1);   // perspective grows with the slider
                _transformer!.Draw(_picture!, _work!, forward.Then(perspective), ResampleMode.Bilinear);
                canvas = (_work!.Texture, WorkWidth, WorkHeight);
                break;
            default:
                DrawKaleidoscope((int)Math.Round(2 + t * 10));
                canvas = (_work!.Texture, WorkWidth, WorkHeight);
                break;
        }

        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _gl.Framebuffer);
        GL.Viewport(0, 0, w, h);
        GL.Disable(EnableCap.ScissorTest);
        if (!_fitted)
        {
            _view.FitToViewport(new Vector2(w, h), new CanvasSize(canvas.Width, canvas.Height));
            _fitted = true;
        }

        _viewer!.Draw(canvas.Texture, canvas.Width, canvas.Height, ViewUniforms.From(_view, h), checkerboard: true);
    }

    private void DrawKaleidoscope(int segments)
    {
        _work!.Clear(1f, 1f, 1f, 1f);
        var assist = new StrokeAssist { Symmetry = SymmetryKind.Kaleidoscope, Axis = new Vector2(WorkWidth / 2f, WorkHeight / 2f), AxisAngleDegrees = 30f, RadialCount = Math.Clamp(segments, 2, 12) };
        var dabs = new List<Dab>();
        for (int i = 0; i < 24; i++)
        {
            float a = i * 0.26f;
            dabs.Add(new Dab(new Vector2(WorkWidth / 2f + 30f + i * 3.2f, WorkHeight / 2f + 28f * MathF.Sin(a * 2f)), 12f + i * 0.4f, 0.9f, a, 0.45f, false, false,
                new Vector3(0.2f + 0.03f * i, 0.4f, 1f - 0.03f * i)));
        }

        _brush!.Draw(_work, new DabBatch(new BrushSettings { Diameter = 16f, Hardness = 0.7f }, dabs), null, SymmetryCopies.Build(assist));
    }
}

using System.Numerics;
using System.Windows;
using OpenTK.Wpf;
using PaintApp.Core.Geometry;
using PaintApp.Rendering;

namespace PaintApp.Wpf;

public partial class MainWindow : Window
{
    private static readonly CanvasSize DocumentSize = new(2048, 1536);

    private readonly ViewTransform _view = new();
    private CanvasRenderer? _renderer;
    private bool _fitRequested = true;

    public MainWindow()
    {
        InitializeComponent();
        GlControl.Start(new GLWpfControlSettings
        {
            MajorVersion = 3,
            MinorVersion = 3,
            RenderContinuously = false, // draw only when we call InvalidateVisual()
        });
    }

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

        _renderer ??= new CanvasRenderer(DocumentSize); // context is current here

        if (_fitRequested)
        {
            _view.FitToViewport(new Vector2(width, height), DocumentSize);
            _fitRequested = false;
        }

        _renderer.Draw(GlControl.Framebuffer, width, height, _view);
    }
}

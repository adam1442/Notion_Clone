using System.Windows;
using System.Windows.Input;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using OpenTK.Windowing.Common;
using OpenTK.Wpf;

namespace LearnOpenGL.HelloWindow;

public partial class MainWindow : Window
{
    private Vector2i _lastSize;

    public MainWindow()
    {
        InitializeComponent();
        GlControl.Start(new GLWpfControlSettings
        {
            MajorVersion = 3,
            MinorVersion = 3,
            Profile = ContextProfile.Core,
        });
    }

    // processInput(): WPF delivers keyboard input as events, so no polling is needed.
    private void Window_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
            Close();
    }

    // The render loop body. WPF owns the loop and the buffer swap; we only issue rendering commands.
    private void GlControl_OnRender(TimeSpan delta)
    {
        // framebuffer_size_callback(): the control's framebuffer is resized by GLWpfControl,
        // so we update glViewport whenever its pixel size changes.
        if (GlControl.PixelSize != _lastSize)
        {
            _lastSize = GlControl.PixelSize;
            GL.Viewport(0, 0, _lastSize.X, _lastSize.Y);
        }

        // state-setting function ...
        GL.ClearColor(0.2f, 0.3f, 0.3f, 1.0f);
        // ... and state-using function
        GL.Clear(ClearBufferMask.ColorBufferBit);
    }
}

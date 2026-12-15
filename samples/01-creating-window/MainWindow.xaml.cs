using System.Windows;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Windowing.Common;
using OpenTK.Wpf;

namespace LearnOpenGL.CreatingWindow;

public partial class MainWindow : Window
{
    private bool _titleUpdated;

    public MainWindow()
    {
        InitializeComponent();

        // Equivalent of the glfwWindowHint calls: request an OpenGL 3.3 core-profile context.
        // OpenTK loads the function pointers itself (this replaces GLAD).
        GlControl.Start(new GLWpfControlSettings
        {
            MajorVersion = 3,
            MinorVersion = 3,
            Profile = ContextProfile.Core,
        });
    }

    // Raised by GLWpfControl every frame; this is our "render loop body".
    private void GlControl_OnRender(TimeSpan delta)
    {
        if (!_titleUpdated)
        {
            // Proves the context is alive: show the driver's reported version in the title bar.
            Title = $"LearnOpenGL - {GL.GetString(StringName.Version)}";
            _titleUpdated = true;
        }

        GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit);
    }
}

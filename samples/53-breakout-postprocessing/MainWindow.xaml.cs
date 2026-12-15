using System.Windows;
using System.Windows.Input;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using ContextProfile = OpenTK.Windowing.Common.ContextProfile; // (a plain "using OpenTK.Windowing.Common;" makes WPF event args ambiguous)
using OpenTK.Wpf;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

public partial class MainWindow : Window
{
    // The Width of the screen
    private const int ScreenWidth = 800;
    // The height of the screen
    private const int ScreenHeight = 600;

    private readonly Game _breakout = new(ScreenWidth, ScreenHeight);
    private bool _initialized;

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

    // when a user presses the escape key, we close the window; the other keys are stored in the game's Keys array
    private void Window_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            Close();
            return;
        }
        int key = (int)e.Key;
        if (key >= 0 && key < _breakout.Keys.Length)
            _breakout.Keys[key] = true;
    }

    private void Window_KeyUp(object sender, KeyEventArgs e)
    {
        int key = (int)e.Key;
        if (key >= 0 && key < _breakout.Keys.Length)
            _breakout.Keys[key] = false;
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        Vector2i size = GlControl.PixelSize;
        if (size.X == 0 || size.Y == 0)
            return;

        if (!_initialized)
        {
            // OpenGL configuration
            GL.Enable(EnableCap.Blend);
            GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);

            // initialize game
            _breakout.Init(size.X, size.Y);
            _initialized = true;
        }

        // the viewport follows the real pixel size of the control (like framebuffer_size_callback in the original)
        GL.Viewport(0, 0, size.X, size.Y);

        // delta time comes from the control's Render event
        float deltaTime = (float)delta.TotalSeconds;

        // the game renders into GLWpfControl's own framebuffer, not into framebuffer 0
        _breakout.ScreenFramebuffer = GlControl.Framebuffer;

        // manage user input
        _breakout.ProcessInput(deltaTime);

        // update game state
        _breakout.Update(deltaTime);

        // render
        GL.ClearColor(0.0f, 0.0f, 0.0f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit);
        _breakout.Render();
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (!_initialized)
            return;
        // delete all resources as loaded using the resource manager
        GlControl.Context?.MakeCurrent();
        _breakout.Dispose();
        ResourceManager.Clear();
    }
}

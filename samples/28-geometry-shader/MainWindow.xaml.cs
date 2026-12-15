using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using ContextProfile = OpenTK.Windowing.Common.ContextProfile; // (a plain "using OpenTK.Windowing.Common;" makes MouseButtonEventArgs ambiguous with WPF)
using OpenTK.Wpf;
using StbImageSharp;

namespace LearnOpenGL.GeometryShaderLesson;

public partial class MainWindow : Window
{
    private enum Demo { Houses, Exploding, Normals }

    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 3.0f));
    private Shader _housesShader = null!;   // vertex + geometry + fragment: points -> houses
    private Shader _explodeShader = null!;   // exploding model
    private Shader _defaultShader = null!;   // ordinary model shader (normal-visualization demo, 1st pass)
    private Shader _normalShader = null!;    // normal visualization (2nd pass, with geometry shader)
    private Model? _backpack;
    private int _housesVao, _housesVbo;
    private Demo _demo = Demo.Houses;
    private float _time;                     // plays the role of glfwGetTime(): accumulated from the Render delta
    private bool _initialized;
    private Vector2i _lastSize;
    private Point _captureCenter;
    private bool _ignoreNextMouseMove;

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

    private void Window_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            if (Mouse.Captured == GlControl)
                StopMouseCapture();
            else
                Close();
            return;
        }
        _keys.Add(e.Key);

        // The key handler only sets a flag; all GL work happens in Render.
        switch (e.Key)
        {
            case Key.D1: _demo = Demo.Houses; break;
            case Key.D2: _demo = Demo.Exploding; break;
            case Key.D3: _demo = Demo.Normals; break;
        }
    }

    private void Window_KeyUp(object sender, KeyEventArgs e) => _keys.Remove(e.Key);

    private void ProcessInput(TimeSpan delta)
    {
        float deltaTime = (float)delta.TotalSeconds;
        if (_keys.Contains(Key.W)) _camera.ProcessKeyboard(CameraMovement.Forward, deltaTime);
        if (_keys.Contains(Key.S)) _camera.ProcessKeyboard(CameraMovement.Backward, deltaTime);
        if (_keys.Contains(Key.A)) _camera.ProcessKeyboard(CameraMovement.Left, deltaTime);
        if (_keys.Contains(Key.D)) _camera.ProcessKeyboard(CameraMovement.Right, deltaTime);
    }

    private void GlControl_OnMouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        GlControl.Focus();
        _captureCenter = new Point(GlControl.ActualWidth / 2.0, GlControl.ActualHeight / 2.0);
        Mouse.Capture(GlControl);
        GlControl.Cursor = Cursors.None;
        _ignoreNextMouseMove = true;
        CenterCursor();
        e.Handled = true;
    }

    private void GlControl_OnMouseMove(object sender, MouseEventArgs e)
    {
        if (Mouse.Captured != GlControl)
            return;
        if (_ignoreNextMouseMove)
        {
            _ignoreNextMouseMove = false;
            return;
        }

        Point position = e.GetPosition(GlControl);
        float xoffset = (float)(position.X - _captureCenter.X);
        float yoffset = (float)(_captureCenter.Y - position.Y); // WPF Y grows downwards.
        if (xoffset == 0.0f && yoffset == 0.0f)
            return;

        _camera.ProcessMouseMovement(xoffset, yoffset);
        _ignoreNextMouseMove = true;
        CenterCursor();
    }

    private void CenterCursor()
    {
        Point screenPoint = GlControl.PointToScreen(_captureCenter);
        SetCursorPos((int)Math.Round(screenPoint.X), (int)Math.Round(screenPoint.Y));
    }

    private void GlControl_OnMouseWheel(object sender, MouseWheelEventArgs e)
    {
        if (Mouse.Captured == GlControl)
            _camera.ProcessMouseScroll(e.Delta / 120.0f);
    }

    private void StopMouseCapture()
    {
        Mouse.Capture(null);
        GlControl.Cursor = Cursors.Arrow;
        _keys.Clear();
    }

    private void GlControl_OnLostMouseCapture(object sender, MouseEventArgs e) => GlControl.Cursor = Cursors.Arrow;

    private void Window_Deactivated(object? sender, EventArgs e) => StopMouseCapture();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetCursorPos(int x, int y);

    private void Initialize()
    {
        // Tell StbImageSharp to flip loaded textures on the y-axis (before loading the model).
        StbImage.stbi_set_flip_vertically_on_load(1);

        // Build and compile our shader programs. The third argument is the new optional geometry shader file.
        string d = Path.Combine(AppContext.BaseDirectory, "shaders");
        _housesShader = new Shader(Path.Combine(d, "houses.vs"), Path.Combine(d, "houses.fs"), Path.Combine(d, "houses.gs"));
        _explodeShader = new Shader(Path.Combine(d, "explode.vs"), Path.Combine(d, "model.fs"), Path.Combine(d, "explode.gs"));
        _defaultShader = new Shader(Path.Combine(d, "default.vs"), Path.Combine(d, "model.fs"));
        _normalShader = new Shader(Path.Combine(d, "normal_visualization.vs"), Path.Combine(d, "normal_visualization.fs"),
            Path.Combine(d, "normal_visualization.gs"));

        // Set up vertex data (and buffer(s)) and configure vertex attributes: 4 points, each with a 2D position and an RGB color.
        float[] points =
        [
            -0.5f,  0.5f, 1.0f, 0.0f, 0.0f, // top-left
             0.5f,  0.5f, 0.0f, 1.0f, 0.0f, // top-right
             0.5f, -0.5f, 0.0f, 0.0f, 1.0f, // bottom-right
            -0.5f, -0.5f, 1.0f, 1.0f, 0.0f  // bottom-left
        ];
        _housesVao = GL.GenVertexArray();
        _housesVbo = GL.GenBuffer();
        GL.BindVertexArray(_housesVao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _housesVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, points.Length * sizeof(float), points, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 2, VertexAttribPointerType.Float, false, 5 * sizeof(float), 0);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, 5 * sizeof(float), 2 * sizeof(float));
        GL.BindVertexArray(0);

        // Configure global OpenGL state.
        GL.Enable(EnableCap.DepthTest);
        _initialized = true;

        // Load the model (only needed by demos 2 and 3). The houses demo works without it.
        string modelPath = Path.Combine(AppContext.BaseDirectory, "models", "backpack", "backpack.obj");
        if (!File.Exists(modelPath))
        {
            MessageBox.Show($"Model not found:\n{modelPath}\n\nDemos 2 and 3 need the backpack: download backpack.zip from learnopengl.com/data/models/backpack.zip and extract it to samples/resources/models/backpack/, then rebuild.",
                "Geometry shader", MessageBoxButton.OK, MessageBoxImage.Warning);
            return;
        }
        _backpack = new Model(modelPath);
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        if (!_initialized)
            Initialize();

        ProcessInput(delta);
        _time += (float)delta.TotalSeconds;
        if (GlControl.PixelSize != _lastSize)
        {
            _lastSize = GlControl.PixelSize;
            GL.Viewport(0, 0, _lastSize.X, _lastSize.Y);
        }

        GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

        switch (_demo)
        {
            case Demo.Houses:
                // draw points: the geometry shader turns each one into a house
                _housesShader.Use();
                GL.BindVertexArray(_housesVao);
                GL.DrawArrays(PrimitiveType.Points, 0, 4);
                break;

            case Demo.Exploding when _backpack is not null:
                SetCameraMatrices(_explodeShader);
                // add time component to geometry shader in the form of a uniform
                _explodeShader.SetFloat("time", _time);
                _backpack.Draw(_explodeShader);
                break;

            case Demo.Normals when _backpack is not null:
                // 1. draw the model as usual
                SetCameraMatrices(_defaultShader);
                _backpack.Draw(_defaultShader);
                // 2. draw the model again, this time only the normal vectors (geometry shader)
                SetCameraMatrices(_normalShader);
                _backpack.Draw(_normalShader);
                break;
        }
    }

    /// <summary>Uploads projection/view/model. Row vectors: C# order would be model * view * projection, here each matrix is a separate uniform.</summary>
    private void SetCameraMatrices(Shader shader)
    {
        shader.Use();
        float aspectRatio = _lastSize.Y == 0 ? 1.0f : (float)_lastSize.X / _lastSize.Y;
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), aspectRatio, 1.0f, 100.0f);
        Matrix4 view = _camera.GetViewMatrix();
        Matrix4 model = Matrix4.Identity;
        shader.SetMatrix4("projection", projection);
        shader.SetMatrix4("view", view);
        shader.SetMatrix4("model", model);
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        StopMouseCapture();
        if (!_initialized)
            return;

        GlControl.Context?.MakeCurrent();
        _backpack?.Dispose();
        GL.DeleteVertexArray(_housesVao);
        GL.DeleteBuffer(_housesVbo);
        _housesShader.Dispose();
        _explodeShader.Dispose();
        _defaultShader.Dispose();
        _normalShader.Dispose();
    }
}

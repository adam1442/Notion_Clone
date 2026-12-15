using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using ContextProfile = OpenTK.Windowing.Common.ContextProfile; // (a plain "using OpenTK.Windowing.Common;" makes MouseButtonEventArgs ambiguous with WPF)
using OpenTK.Wpf;

namespace LearnOpenGL.MaterialsLesson;

public partial class MainWindow : Window
{
    // Position (3 floats) + normal (3 floats) per vertex (same data as the previous chapter).
    private readonly float[] _vertices =
    [
        -0.5f, -0.5f, -0.5f,  0.0f,  0.0f, -1.0f,
         0.5f, -0.5f, -0.5f,  0.0f,  0.0f, -1.0f,
         0.5f,  0.5f, -0.5f,  0.0f,  0.0f, -1.0f,
         0.5f,  0.5f, -0.5f,  0.0f,  0.0f, -1.0f,
        -0.5f,  0.5f, -0.5f,  0.0f,  0.0f, -1.0f,
        -0.5f, -0.5f, -0.5f,  0.0f,  0.0f, -1.0f,

        -0.5f, -0.5f,  0.5f,  0.0f,  0.0f,  1.0f,
         0.5f, -0.5f,  0.5f,  0.0f,  0.0f,  1.0f,
         0.5f,  0.5f,  0.5f,  0.0f,  0.0f,  1.0f,
         0.5f,  0.5f,  0.5f,  0.0f,  0.0f,  1.0f,
        -0.5f,  0.5f,  0.5f,  0.0f,  0.0f,  1.0f,
        -0.5f, -0.5f,  0.5f,  0.0f,  0.0f,  1.0f,

        -0.5f,  0.5f,  0.5f, -1.0f,  0.0f,  0.0f,
        -0.5f,  0.5f, -0.5f, -1.0f,  0.0f,  0.0f,
        -0.5f, -0.5f, -0.5f, -1.0f,  0.0f,  0.0f,
        -0.5f, -0.5f, -0.5f, -1.0f,  0.0f,  0.0f,
        -0.5f, -0.5f,  0.5f, -1.0f,  0.0f,  0.0f,
        -0.5f,  0.5f,  0.5f, -1.0f,  0.0f,  0.0f,

         0.5f,  0.5f,  0.5f,  1.0f,  0.0f,  0.0f,
         0.5f,  0.5f, -0.5f,  1.0f,  0.0f,  0.0f,
         0.5f, -0.5f, -0.5f,  1.0f,  0.0f,  0.0f,
         0.5f, -0.5f, -0.5f,  1.0f,  0.0f,  0.0f,
         0.5f, -0.5f,  0.5f,  1.0f,  0.0f,  0.0f,
         0.5f,  0.5f,  0.5f,  1.0f,  0.0f,  0.0f,

        -0.5f, -0.5f, -0.5f,  0.0f, -1.0f,  0.0f,
         0.5f, -0.5f, -0.5f,  0.0f, -1.0f,  0.0f,
         0.5f, -0.5f,  0.5f,  0.0f, -1.0f,  0.0f,
         0.5f, -0.5f,  0.5f,  0.0f, -1.0f,  0.0f,
        -0.5f, -0.5f,  0.5f,  0.0f, -1.0f,  0.0f,
        -0.5f, -0.5f, -0.5f,  0.0f, -1.0f,  0.0f,

        -0.5f,  0.5f, -0.5f,  0.0f,  1.0f,  0.0f,
         0.5f,  0.5f, -0.5f,  0.0f,  1.0f,  0.0f,
         0.5f,  0.5f,  0.5f,  0.0f,  1.0f,  0.0f,
         0.5f,  0.5f,  0.5f,  0.0f,  1.0f,  0.0f,
        -0.5f,  0.5f,  0.5f,  0.0f,  1.0f,  0.0f,
        -0.5f,  0.5f, -0.5f,  0.0f,  1.0f,  0.0f,
    ];

    // The light's position in world-space coordinates.
    private readonly Vector3 _lightPos = new(1.2f, 1.0f, 2.0f);

    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 3.0f));
    private int _vbo, _cubeVao, _lightCubeVao;
    private Shader _lightingShader = null!;
    private Shader _lightCubeShader = null!;
    private TimeSpan _elapsed;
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
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        _lightingShader = new Shader(Path.Combine(shaderDir, "materials.vs"), Path.Combine(shaderDir, "materials.fs"));
        _lightCubeShader = new Shader(Path.Combine(shaderDir, "light_cube.vs"), Path.Combine(shaderDir, "light_cube.fs"));

        _vbo = GL.GenBuffer();
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, _vertices.Length * sizeof(float), _vertices, BufferUsageHint.StaticDraw);

        // The container's VAO: position (location 0) and normal (location 1).
        _cubeVao = GL.GenVertexArray();
        GL.BindVertexArray(_cubeVao);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 6 * sizeof(float), 0);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, 6 * sizeof(float), 3 * sizeof(float));
        GL.EnableVertexAttribArray(1);

        // The light's VAO: same VBO, but only the position is used (the stride is 6 floats).
        _lightCubeVao = GL.GenVertexArray();
        GL.BindVertexArray(_lightCubeVao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 6 * sizeof(float), 0);
        GL.EnableVertexAttribArray(0);

        GL.Enable(EnableCap.DepthTest);
        _initialized = true;
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        if (!_initialized)
            Initialize();

        _elapsed += delta;
        ProcessInput(delta);
        if (GlControl.PixelSize != _lastSize)
        {
            _lastSize = GlControl.PixelSize;
            GL.Viewport(0, 0, _lastSize.X, _lastSize.Y);
        }

        GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

        float aspectRatio = _lastSize.Y == 0 ? 1.0f : (float)_lastSize.X / _lastSize.Y;
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), aspectRatio, 0.1f, 100.0f);
        Matrix4 view = _camera.GetViewMatrix();

        // Be sure to activate the shader when setting uniforms / drawing objects.
        _lightingShader.Use();
        _lightingShader.SetVector3("light.position", _lightPos);
        _lightingShader.SetVector3("viewPos", _camera.Position);

        // Light properties: the light's colour changes over time (glfwGetTime() -> time accumulated from WPF's delta).
        float time = (float)_elapsed.TotalSeconds;
        Vector3 lightColor = new(MathF.Sin(time * 2.0f), MathF.Sin(time * 0.7f), MathF.Sin(time * 1.3f));
        Vector3 diffuseColor = lightColor * new Vector3(0.5f); // decrease the influence
        Vector3 ambientColor = diffuseColor * new Vector3(0.2f); // low influence
        _lightingShader.SetVector3("light.ambient", ambientColor);
        _lightingShader.SetVector3("light.diffuse", diffuseColor);
        _lightingShader.SetVector3("light.specular", 1.0f, 1.0f, 1.0f);

        // Material properties.
        _lightingShader.SetVector3("material.ambient", 1.0f, 0.5f, 0.31f);
        _lightingShader.SetVector3("material.diffuse", 1.0f, 0.5f, 0.31f);
        _lightingShader.SetVector3("material.specular", 0.5f, 0.5f, 0.5f); // specular lighting doesn't have full effect on this object's material
        _lightingShader.SetFloat("material.shininess", 32.0f);

        _lightingShader.SetMatrix4("projection", projection);
        _lightingShader.SetMatrix4("view", view);
        _lightingShader.SetMatrix4("model", Matrix4.Identity);

        // Render the cube.
        GL.BindVertexArray(_cubeVao);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 36);

        // Also draw the lamp object: scale first, then translate (row vectors).
        _lightCubeShader.Use();
        _lightCubeShader.SetMatrix4("projection", projection);
        _lightCubeShader.SetMatrix4("view", view);
        Matrix4 model = Matrix4.CreateScale(0.2f) * Matrix4.CreateTranslation(_lightPos);
        _lightCubeShader.SetMatrix4("model", model);

        GL.BindVertexArray(_lightCubeVao);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        StopMouseCapture();
        if (!_initialized)
            return;

        GlControl.Context?.MakeCurrent();
        GL.DeleteVertexArray(_cubeVao);
        GL.DeleteVertexArray(_lightCubeVao);
        GL.DeleteBuffer(_vbo);
        _lightingShader.Dispose();
        _lightCubeShader.Dispose();
    }
}

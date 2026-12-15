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

namespace LearnOpenGL.BlendingLesson;

public partial class MainWindow : Window
{
    // Position (3 floats) + texture coordinates (2 floats) per vertex.
    private readonly float[] _cubeVertices =
    [
        -0.5f, -0.5f, -0.5f, 0.0f, 0.0f,
        0.5f, -0.5f, -0.5f, 1.0f, 0.0f,
        0.5f, 0.5f, -0.5f, 1.0f, 1.0f,
        0.5f, 0.5f, -0.5f, 1.0f, 1.0f,
        -0.5f, 0.5f, -0.5f, 0.0f, 1.0f,
        -0.5f, -0.5f, -0.5f, 0.0f, 0.0f,

        -0.5f, -0.5f, 0.5f, 0.0f, 0.0f,
        0.5f, -0.5f, 0.5f, 1.0f, 0.0f,
        0.5f, 0.5f, 0.5f, 1.0f, 1.0f,
        0.5f, 0.5f, 0.5f, 1.0f, 1.0f,
        -0.5f, 0.5f, 0.5f, 0.0f, 1.0f,
        -0.5f, -0.5f, 0.5f, 0.0f, 0.0f,

        -0.5f, 0.5f, 0.5f, 1.0f, 0.0f,
        -0.5f, 0.5f, -0.5f, 1.0f, 1.0f,
        -0.5f, -0.5f, -0.5f, 0.0f, 1.0f,
        -0.5f, -0.5f, -0.5f, 0.0f, 1.0f,
        -0.5f, -0.5f, 0.5f, 0.0f, 0.0f,
        -0.5f, 0.5f, 0.5f, 1.0f, 0.0f,

        0.5f, 0.5f, 0.5f, 1.0f, 0.0f,
        0.5f, 0.5f, -0.5f, 1.0f, 1.0f,
        0.5f, -0.5f, -0.5f, 0.0f, 1.0f,
        0.5f, -0.5f, -0.5f, 0.0f, 1.0f,
        0.5f, -0.5f, 0.5f, 0.0f, 0.0f,
        0.5f, 0.5f, 0.5f, 1.0f, 0.0f,

        -0.5f, -0.5f, -0.5f, 0.0f, 1.0f,
        0.5f, -0.5f, -0.5f, 1.0f, 1.0f,
        0.5f, -0.5f, 0.5f, 1.0f, 0.0f,
        0.5f, -0.5f, 0.5f, 1.0f, 0.0f,
        -0.5f, -0.5f, 0.5f, 0.0f, 0.0f,
        -0.5f, -0.5f, -0.5f, 0.0f, 1.0f,

        -0.5f, 0.5f, -0.5f, 0.0f, 1.0f,
        0.5f, 0.5f, -0.5f, 1.0f, 1.0f,
        0.5f, 0.5f, 0.5f, 1.0f, 0.0f,
        0.5f, 0.5f, 0.5f, 1.0f, 0.0f,
        -0.5f, 0.5f, 0.5f, 0.0f, 0.0f,
        -0.5f, 0.5f, -0.5f, 0.0f, 1.0f,
    ];

    // The floor. The texture coordinates go up to 2 (together with TextureWrapMode.Repeat) so that the floor texture repeats.
    private readonly float[] _planeVertices =
    [
        5.0f, -0.5f, 5.0f, 2.0f, 0.0f,
        -5.0f, -0.5f, 5.0f, 0.0f, 0.0f,
        -5.0f, -0.5f, -5.0f, 0.0f, 2.0f,

        5.0f, -0.5f, 5.0f, 2.0f, 0.0f,
        -5.0f, -0.5f, -5.0f, 0.0f, 2.0f,
        5.0f, -0.5f, -5.0f, 2.0f, 2.0f,
    ];

    // A quad (2 triangles) for the grass / the windows; origin at the left edge, 1 unit wide and high.
    private readonly float[] _transparentVertices =
    [
        0.0f, 0.5f, 0.0f, 0.0f, 1.0f,
        0.0f, -0.5f, 0.0f, 0.0f, 0.0f,
        1.0f, -0.5f, 0.0f, 1.0f, 0.0f,

        0.0f, 0.5f, 0.0f, 0.0f, 1.0f,
        1.0f, -0.5f, 0.0f, 1.0f, 0.0f,
        1.0f, 0.5f, 0.0f, 1.0f, 1.0f,
    ];

    // Positions of the grass leaves / windows.
    private readonly List<Vector3> _vegetation =
    [
        new(-1.5f, 0.0f, -0.48f),
        new(1.5f, 0.0f, 0.51f),
        new(0.0f, 0.0f, 0.7f),
        new(-0.3f, 0.0f, -2.3f),
        new(0.5f, 0.0f, -0.6f),
    ];

    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 3.0f));
    private int _cubeVao, _cubeVbo, _planeVao, _planeVbo, _transparentVao, _transparentVbo;
    private int _cubeTexture, _floorTexture, _grassTexture, _windowTexture;
    private Shader _shader = null!;
    private int _mode = 2;           // keys 1/2: 1 = grass with discard, 2 = windows with blending
    private bool _sortWindows = true; // key S: draw the windows far-to-near (true) or in list order (false)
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
        switch (e.Key)
        {
            case Key.D1: _mode = 1; return;
            case Key.D2: _mode = 2; return;
            case Key.S: _sortWindows = !_sortWindows; return;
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
        // Configure global OpenGL state.
        GL.Enable(EnableCap.DepthTest);
        GL.DepthFunc(DepthFunction.Less);

        // Build and compile our shader program.
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        _shader = new Shader(Path.Combine(shaderDir, "blending.vs"), Path.Combine(shaderDir, "blending.fs"));

        // Cube VAO: position (0) + texture coordinates (1); stride = 5 floats.
        (_cubeVao, _cubeVbo) = CreateVao(_cubeVertices);
        // Plane VAO.
        (_planeVao, _planeVbo) = CreateVao(_planeVertices);
        // Transparent quad VAO (grass and windows).
        (_transparentVao, _transparentVbo) = CreateVao(_transparentVertices);

        // Load the textures (the image is flipped so that (0,0) is the bottom-left corner, like OpenGL expects).
        StbImage.stbi_set_flip_vertically_on_load(1);
        _cubeTexture = LoadTexture("marble.jpg");
        _floorTexture = LoadTexture("metal.png");
        // Textures with an alpha channel use ClampToEdge so the border is not interpolated with the opposite edge.
        _grassTexture = LoadTexture("grass.png", clampToEdge: true);
        _windowTexture = LoadTexture("blending_transparent_window.png", clampToEdge: true);

        // Shader configuration.
        _shader.Use();
        _shader.SetInt("texture1", 0);
        _initialized = true;
    }

    // Creates a VAO/VBO pair for vertices laid out as position (3 floats) + texture coordinates (2 floats).
    private static (int Vao, int Vbo) CreateVao(float[] vertices)
    {
        int vao = GL.GenVertexArray();
        int vbo = GL.GenBuffer();
        GL.BindVertexArray(vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, vertices.Length * sizeof(float), vertices, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 5 * sizeof(float), 0);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 2, VertexAttribPointerType.Float, false, 5 * sizeof(float), 3 * sizeof(float));
        GL.BindVertexArray(0);
        return (vao, vbo);
    }

    private static int LoadTexture(string fileName, bool clampToEdge = false)
    {
        int texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, texture);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)(clampToEdge ? TextureWrapMode.ClampToEdge : TextureWrapMode.Repeat));
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)(clampToEdge ? TextureWrapMode.ClampToEdge : TextureWrapMode.Repeat));
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);

        // Always decode to RGBA: it is valid for both the PNG (with alpha) and for any RGB image.
        using FileStream stream = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "textures", fileName));
        ImageResult image = ImageResult.FromStream(stream, ColorComponents.RedGreenBlueAlpha);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba, image.Width, image.Height, 0,
            PixelFormat.Rgba, PixelType.UnsignedByte, image.Data);
        GL.GenerateMipmap(GenerateMipmapTarget.Texture2D);
        return texture;
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        if (!_initialized)
            Initialize();

        ProcessInput(delta);
        if (GlControl.PixelSize != _lastSize)
        {
            _lastSize = GlControl.PixelSize;
            GL.Viewport(0, 0, _lastSize.X, _lastSize.Y);
        }

        GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

        _shader.Use();
        float aspectRatio = _lastSize.Y == 0 ? 1.0f : (float)_lastSize.X / _lastSize.Y;
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), aspectRatio, 0.1f, 100.0f);
        _shader.SetMatrix4("view", _camera.GetViewMatrix());
        _shader.SetMatrix4("projection", projection);

        // Opaque objects first: the cubes and the floor (no blending needed).
        GL.Disable(EnableCap.Blend);
        _shader.SetInt("useDiscard", 0);
        GL.BindVertexArray(_cubeVao);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _cubeTexture);
        _shader.SetMatrix4("model", Matrix4.CreateTranslation(-1.0f, 0.0f, -1.0f));
        GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
        _shader.SetMatrix4("model", Matrix4.CreateTranslation(2.0f, 0.0f, 0.0f));
        GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
        GL.BindVertexArray(_planeVao);
        GL.BindTexture(TextureTarget.Texture2D, _floorTexture);
        _shader.SetMatrix4("model", Matrix4.Identity);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 6);

        GL.BindVertexArray(_transparentVao);
        if (_mode == 1)
        {
            // Grass: fully opaque or fully transparent texels, so we simply discard the transparent fragments in the shader.
            _shader.SetInt("useDiscard", 1);
            GL.BindTexture(TextureTarget.Texture2D, _grassTexture);
            foreach (Vector3 position in _vegetation)
                DrawQuad(position);
        }
        else
        {
            // Windows: semi-transparent, so enable blending: C_result = C_source * alpha_source + C_destination * (1 - alpha_source).
            GL.Enable(EnableCap.Blend);
            GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);
            GL.BindTexture(TextureTarget.Texture2D, _windowTexture);

            if (_sortWindows)
            {
                // Sort the transparent windows before rendering: the key is the distance to the camera (same limitation as std::map:
                // two windows at exactly the same distance would overwrite each other).
                SortedDictionary<float, Vector3> sorted = [];
                foreach (Vector3 window in _vegetation)
                {
                    float distance = (_camera.Position - window).Length;
                    sorted[distance] = window;
                }
                // Reverse order: from the farthest to the nearest window.
                foreach (KeyValuePair<float, Vector3> entry in sorted.Reverse())
                    DrawQuad(entry.Value);
            }
            else
            {
                foreach (Vector3 position in _vegetation)
                    DrawQuad(position);
            }
        }
        GL.BindVertexArray(0);
    }

    private void DrawQuad(Vector3 position)
    {
        _shader.SetMatrix4("model", Matrix4.CreateTranslation(position));
        GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        StopMouseCapture();
        if (!_initialized)
            return;

        GlControl.Context?.MakeCurrent();
        GL.DeleteVertexArray(_cubeVao);
        GL.DeleteVertexArray(_planeVao);
        GL.DeleteVertexArray(_transparentVao);
        GL.DeleteBuffer(_cubeVbo);
        GL.DeleteBuffer(_planeVbo);
        GL.DeleteBuffer(_transparentVbo);
        GL.DeleteTexture(_cubeTexture);
        GL.DeleteTexture(_floorTexture);
        GL.DeleteTexture(_grassTexture);
        GL.DeleteTexture(_windowTexture);
        _shader.Dispose();
    }
}

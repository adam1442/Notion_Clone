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

namespace LearnOpenGL.ParallaxMappingLesson;

public partial class MainWindow : Window
{
    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 3.0f));

    private Shader _shader = null!;
    private int _quadVao, _quadVbo;
    private int _diffuseMap, _normalMap, _heightMap;
    private float _heightScale = 0.1f; // adjust with Q and E keys
    private float _elapsed; // replaces glfwGetTime(): sum of the Render event's TimeSpan deltas

    // lighting info
    private readonly Vector3 _lightPos = new(0.5f, 1.0f, 0.3f);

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

        // the original changes heightScale by 0.0005 per frame (Q: lower, E: higher); here ~0.03 per second (= 0.0005 at 60 FPS)
        if (_keys.Contains(Key.Q)) _heightScale = MathF.Max(_heightScale - 0.03f * deltaTime, 0.0f);
        if (_keys.Contains(Key.E)) _heightScale = MathF.Min(_heightScale + 0.03f * deltaTime, 1.0f);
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
        // Build and compile shaders.
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        _shader = new Shader(Path.Combine(shaderDir, "parallax_mapping.vs"), Path.Combine(shaderDir, "parallax_mapping.fs"));

        // Load textures.
        StbImage.stbi_set_flip_vertically_on_load(1);
        _diffuseMap = LoadTexture("bricks2.jpg");
        _normalMap = LoadTexture("bricks2_normal.jpg");
        _heightMap = LoadTexture("bricks2_disp.jpg");

        // Shader configuration.
        _shader.Use();
        _shader.SetInt("diffuseMap", 0);
        _shader.SetInt("normalMap", 1);
        _shader.SetInt("depthMap", 2);

        CreateQuad();

        GL.Enable(EnableCap.DepthTest);
        _initialized = true;
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        if (!_initialized)
            Initialize();

        ProcessInput(delta);
        _elapsed += (float)delta.TotalSeconds;
        if (GlControl.PixelSize != _lastSize)
            _lastSize = GlControl.PixelSize;
        if (_lastSize.X == 0 || _lastSize.Y == 0)
            return;

        GL.Viewport(0, 0, _lastSize.X, _lastSize.Y);
        GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

        // configure view/projection matrices
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), (float)_lastSize.X / _lastSize.Y, 0.1f, 100.0f);
        Matrix4 view = _camera.GetViewMatrix();
        _shader.Use();
        _shader.SetMatrix4("projection", projection);
        _shader.SetMatrix4("view", view);

        // render parallax-mapped quad: rotate the quad to show parallax mapping from multiple directions
        Matrix4 model = Matrix4.CreateFromAxisAngle(
            Vector3.Normalize(new Vector3(1.0f, 0.0f, 1.0f)), MathHelper.DegreesToRadians(_elapsed * -10.0f));
        _shader.SetMatrix4("model", model);
        _shader.SetVector3("viewPos", _camera.Position);
        _shader.SetVector3("lightPos", _lightPos);
        _shader.SetFloat("heightScale", _heightScale); // adjust with Q and E keys
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _diffuseMap);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, _normalMap);
        GL.ActiveTexture(TextureUnit.Texture2);
        GL.BindTexture(TextureTarget.Texture2D, _heightMap);
        RenderQuad();

        // render light source (simply re-renders a smaller plane at the light's position for debugging/visualization)
        model = Matrix4.CreateScale(0.1f) * Matrix4.CreateTranslation(_lightPos);
        _shader.SetMatrix4("model", model);
        RenderQuad();
    }

    /// <summary>
    /// Builds a quad with per-vertex tangent and bitangent, calculated by hand exactly like in the lesson text.
    /// Vertex layout (14 floats): position (3), normal (3), texcoords (2), tangent (3), bitangent (3).
    /// </summary>
    private void CreateQuad()
    {
        // positions
        Vector3 pos1 = new(-1.0f,  1.0f, 0.0f);
        Vector3 pos2 = new(-1.0f, -1.0f, 0.0f);
        Vector3 pos3 = new( 1.0f, -1.0f, 0.0f);
        Vector3 pos4 = new( 1.0f,  1.0f, 0.0f);
        // texture coordinates
        Vector2 uv1 = new(0.0f, 1.0f);
        Vector2 uv2 = new(0.0f, 0.0f);
        Vector2 uv3 = new(1.0f, 0.0f);
        Vector2 uv4 = new(1.0f, 1.0f);
        // normal vector
        Vector3 nm = new(0.0f, 0.0f, 1.0f);

        // calculate tangent/bitangent vectors of both triangles
        (Vector3 tangent1, Vector3 bitangent1) = TangentBitangent(pos1, pos2, pos3, uv1, uv2, uv3); // triangle 1
        (Vector3 tangent2, Vector3 bitangent2) = TangentBitangent(pos1, pos3, pos4, uv1, uv3, uv4); // triangle 2

        float[] quadVertices =
        [
            // positions            // normal         // texcoords  // tangent                          // bitangent
            pos1.X, pos1.Y, pos1.Z, nm.X, nm.Y, nm.Z, uv1.X, uv1.Y, tangent1.X, tangent1.Y, tangent1.Z, bitangent1.X, bitangent1.Y, bitangent1.Z,
            pos2.X, pos2.Y, pos2.Z, nm.X, nm.Y, nm.Z, uv2.X, uv2.Y, tangent1.X, tangent1.Y, tangent1.Z, bitangent1.X, bitangent1.Y, bitangent1.Z,
            pos3.X, pos3.Y, pos3.Z, nm.X, nm.Y, nm.Z, uv3.X, uv3.Y, tangent1.X, tangent1.Y, tangent1.Z, bitangent1.X, bitangent1.Y, bitangent1.Z,

            pos1.X, pos1.Y, pos1.Z, nm.X, nm.Y, nm.Z, uv1.X, uv1.Y, tangent2.X, tangent2.Y, tangent2.Z, bitangent2.X, bitangent2.Y, bitangent2.Z,
            pos3.X, pos3.Y, pos3.Z, nm.X, nm.Y, nm.Z, uv3.X, uv3.Y, tangent2.X, tangent2.Y, tangent2.Z, bitangent2.X, bitangent2.Y, bitangent2.Z,
            pos4.X, pos4.Y, pos4.Z, nm.X, nm.Y, nm.Z, uv4.X, uv4.Y, tangent2.X, tangent2.Y, tangent2.Z, bitangent2.X, bitangent2.Y, bitangent2.Z,
        ];

        // configure plane VAO
        _quadVao = GL.GenVertexArray();
        _quadVbo = GL.GenBuffer();
        GL.BindVertexArray(_quadVao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _quadVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, quadVertices.Length * sizeof(float), quadVertices, BufferUsageHint.StaticDraw);
        int stride = 14 * sizeof(float);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, stride, 0);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, stride, 3 * sizeof(float));
        GL.EnableVertexAttribArray(2);
        GL.VertexAttribPointer(2, 2, VertexAttribPointerType.Float, false, stride, 6 * sizeof(float));
        GL.EnableVertexAttribArray(3);
        GL.VertexAttribPointer(3, 3, VertexAttribPointerType.Float, false, stride, 8 * sizeof(float));
        GL.EnableVertexAttribArray(4);
        GL.VertexAttribPointer(4, 3, VertexAttribPointerType.Float, false, stride, 11 * sizeof(float));
        GL.BindVertexArray(0);
    }

    /// <summary>The equation of the lesson: tangent and bitangent of one triangle from its edges and delta UVs.</summary>
    private static (Vector3 Tangent, Vector3 Bitangent) TangentBitangent(
        Vector3 pos1, Vector3 pos2, Vector3 pos3, Vector2 uv1, Vector2 uv2, Vector2 uv3)
    {
        Vector3 edge1 = pos2 - pos1;
        Vector3 edge2 = pos3 - pos1;
        Vector2 deltaUV1 = uv2 - uv1;
        Vector2 deltaUV2 = uv3 - uv1;

        float f = 1.0f / (deltaUV1.X * deltaUV2.Y - deltaUV2.X * deltaUV1.Y);

        Vector3 tangent = new(
            f * (deltaUV2.Y * edge1.X - deltaUV1.Y * edge2.X),
            f * (deltaUV2.Y * edge1.Y - deltaUV1.Y * edge2.Y),
            f * (deltaUV2.Y * edge1.Z - deltaUV1.Y * edge2.Z));

        Vector3 bitangent = new(
            f * (-deltaUV2.X * edge1.X + deltaUV1.X * edge2.X),
            f * (-deltaUV2.X * edge1.Y + deltaUV1.X * edge2.Y),
            f * (-deltaUV2.X * edge1.Z + deltaUV1.X * edge2.Z));

        return (tangent, bitangent);
    }

    private void RenderQuad()
    {
        GL.BindVertexArray(_quadVao);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
        GL.BindVertexArray(0);
    }

    private static int LoadTexture(string fileName)
    {
        int texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, texture);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);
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

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        StopMouseCapture();
        if (!_initialized)
            return;

        GlControl.Context?.MakeCurrent();
        GL.DeleteVertexArray(_quadVao);
        GL.DeleteBuffer(_quadVbo);
        GL.DeleteTexture(_diffuseMap);
        GL.DeleteTexture(_normalMap);
        GL.DeleteTexture(_heightMap);
        _shader.Dispose();
    }
}

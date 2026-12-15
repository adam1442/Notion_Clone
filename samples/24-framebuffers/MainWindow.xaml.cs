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

namespace LearnOpenGL.FramebuffersLesson;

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

    // A quad that fills the entire screen, in normalized device coordinates: position (2 floats) + texture coordinates (2 floats).
    private readonly float[] _quadVertices =
    [
        -1.0f,  1.0f, 0.0f, 1.0f,
        -1.0f, -1.0f, 0.0f, 0.0f,
         1.0f, -1.0f, 1.0f, 0.0f,

        -1.0f,  1.0f, 0.0f, 1.0f,
         1.0f, -1.0f, 1.0f, 0.0f,
         1.0f,  1.0f, 1.0f, 1.0f,
    ];

    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 3.0f));
    private int _cubeVao, _cubeVbo, _planeVao, _planeVbo, _quadVao, _quadVbo;
    private int _cubeTexture, _floorTexture;
    private int _framebuffer, _textureColorbuffer, _rbo;   // our own framebuffer (an FBO), NOT GLWpfControl's
    private Shader _shader = null!, _screenShader = null!;
    private int _effect;          // keys 0..5: none, inversion, grayscale, sharpen, blur, edge detection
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
            case Key.D0: _effect = 0; return;
            case Key.D1: _effect = 1; return;
            case Key.D2: _effect = 2; return;
            case Key.D3: _effect = 3; return;
            case Key.D4: _effect = 4; return;
            case Key.D5: _effect = 5; return;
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

    private void Initialize(Vector2i size)
    {
        // Configure global OpenGL state.
        GL.Enable(EnableCap.DepthTest);

        // Build and compile our shader programs.
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        _shader = new Shader(Path.Combine(shaderDir, "framebuffers.vs"), Path.Combine(shaderDir, "framebuffers.fs"));
        _screenShader = new Shader(Path.Combine(shaderDir, "framebuffers_screen.vs"), Path.Combine(shaderDir, "framebuffers_screen.fs"));

        // Cube and plane: position (3 floats) + texture coordinates (2 floats).
        (_cubeVao, _cubeVbo) = CreateVao(_cubeVertices, 5, (0, 3, 0), (1, 2, 3));
        (_planeVao, _planeVbo) = CreateVao(_planeVertices, 5, (0, 3, 0), (1, 2, 3));
        // Screen quad: position (2 floats) + texture coordinates (2 floats).
        (_quadVao, _quadVbo) = CreateVao(_quadVertices, 4, (0, 2, 0), (1, 2, 2));

        // Load the textures (flipped so that (0,0) is the bottom-left corner, like OpenGL expects).
        StbImage.stbi_set_flip_vertically_on_load(1);
        _cubeTexture = LoadTexture("container.jpg");
        _floorTexture = LoadTexture("metal.png");

        // Shader configuration.
        _shader.Use();
        _shader.SetInt("texture1", 0);
        _screenShader.Use();
        _screenShader.SetInt("screenTexture", 0);

        // Framebuffer configuration.
        _framebuffer = GL.GenFramebuffer();
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _framebuffer);

        // Create a color attachment texture. The memory is only allocated (data = IntPtr.Zero); it is filled when we render.
        _textureColorbuffer = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, _textureColorbuffer);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
        GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, _textureColorbuffer, 0);

        // Create a renderbuffer object for depth and stencil attachment (we won't be sampling these).
        _rbo = GL.GenRenderbuffer();
        GL.FramebufferRenderbuffer(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthStencilAttachment, RenderbufferTarget.Renderbuffer, _rbo);

        // Allocate the storage of both attachments for the current size (also called again when the window is resized).
        ResizeFramebufferAttachments(size);

        // Now that we actually created the framebuffer and added all attachments, check that it is complete.
        if (GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer) != FramebufferErrorCode.FramebufferComplete)
            throw new InvalidOperationException("ERROR::FRAMEBUFFER:: Framebuffer is not complete!");
        GlControl.BindScreenFramebuffer(); // NOT framebuffer 0: GLWpfControl renders into its own framebuffer.
        _initialized = true;
    }

    // (Re)allocates the color texture and the depth/stencil renderbuffer so that they match the size of the control in pixels.
    private void ResizeFramebufferAttachments(Vector2i size)
    {
        GL.BindTexture(TextureTarget.Texture2D, _textureColorbuffer);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgb, size.X, size.Y, 0,
            PixelFormat.Rgb, PixelType.UnsignedByte, IntPtr.Zero);
        GL.BindTexture(TextureTarget.Texture2D, 0);

        GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, _rbo);
        GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.Depth24Stencil8, size.X, size.Y);
        GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, 0);
    }

    // Creates a VAO/VBO pair. Each attribute is (location, component count, offset in floats).
    private static (int Vao, int Vbo) CreateVao(float[] vertices, int strideInFloats, params (int Location, int Size, int Offset)[] attributes)
    {
        int vao = GL.GenVertexArray();
        int vbo = GL.GenBuffer();
        GL.BindVertexArray(vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, vertices.Length * sizeof(float), vertices, BufferUsageHint.StaticDraw);
        foreach (var (location, size, offset) in attributes)
        {
            GL.EnableVertexAttribArray(location);
            GL.VertexAttribPointer(location, size, VertexAttribPointerType.Float, false, strideInFloats * sizeof(float), offset * sizeof(float));
        }
        GL.BindVertexArray(0);
        return (vao, vbo);
    }

    private static int LoadTexture(string fileName)
    {
        int texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, texture);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);

        using FileStream stream = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "textures", fileName));
        ImageResult image = ImageResult.FromStream(stream, ColorComponents.RedGreenBlueAlpha);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba, image.Width, image.Height, 0,
            PixelFormat.Rgba, PixelType.UnsignedByte, image.Data);
        GL.GenerateMipmap(GenerateMipmapTarget.Texture2D);
        return texture;
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        Vector2i size = GlControl.PixelSize;
        if (size.X == 0 || size.Y == 0)
            return; // a framebuffer attachment with zero size would make the FBO incomplete

        if (!_initialized)
            Initialize(size);

        ProcessInput(delta);
        if (size != _lastSize)
        {
            _lastSize = size;
            ResizeFramebufferAttachments(size); // keep the FBO the same size as the screen
        }

        // ---- first pass: render the scene into our framebuffer ----
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _framebuffer);
        GL.Viewport(0, 0, size.X, size.Y);
        GL.Enable(EnableCap.DepthTest); // enable depth testing (it is disabled for rendering the screen-space quad)

        // Make sure we clear the framebuffer's content.
        GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

        _shader.Use();
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), (float)size.X / size.Y, 0.1f, 100.0f);
        _shader.SetMatrix4("view", _camera.GetViewMatrix());
        _shader.SetMatrix4("projection", projection);

        // Cubes.
        GL.BindVertexArray(_cubeVao);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _cubeTexture);
        _shader.SetMatrix4("model", Matrix4.CreateTranslation(-1.0f, 0.0f, -1.0f));
        GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
        _shader.SetMatrix4("model", Matrix4.CreateTranslation(2.0f, 0.0f, 0.0f));
        GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
        // Floor.
        GL.BindVertexArray(_planeVao);
        GL.BindTexture(TextureTarget.Texture2D, _floorTexture);
        _shader.SetMatrix4("model", Matrix4.Identity);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
        GL.BindVertexArray(0);

        // ---- second pass: back to the "screen" = GLWpfControl's framebuffer (NOT 0) ----
        GlControl.BindScreenFramebuffer();
        GL.Viewport(0, 0, size.X, size.Y);
        GL.ClearColor(1.0f, 1.0f, 1.0f, 1.0f); // not really necessary, since the quad covers everything
        GL.Clear(ClearBufferMask.ColorBufferBit);

        _screenShader.Use();
        _screenShader.SetInt("effect", _effect);
        GL.BindVertexArray(_quadVao);
        GL.Disable(EnableCap.DepthTest); // so the screen-space quad isn't discarded by depth testing
        GL.BindTexture(TextureTarget.Texture2D, _textureColorbuffer); // use the color attachment texture as the quad's texture
        GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
        GL.BindVertexArray(0);
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        StopMouseCapture();
        if (!_initialized)
            return;

        GlControl.Context?.MakeCurrent();
        GL.DeleteVertexArray(_cubeVao);
        GL.DeleteVertexArray(_planeVao);
        GL.DeleteVertexArray(_quadVao);
        GL.DeleteBuffer(_cubeVbo);
        GL.DeleteBuffer(_planeVbo);
        GL.DeleteBuffer(_quadVbo);
        GL.DeleteTexture(_cubeTexture);
        GL.DeleteTexture(_floorTexture);
        GL.DeleteTexture(_textureColorbuffer);
        GL.DeleteRenderbuffer(_rbo);
        GL.DeleteFramebuffer(_framebuffer);
        _shader.Dispose();
        _screenShader.Dispose();
    }
}

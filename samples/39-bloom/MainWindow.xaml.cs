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

namespace LearnOpenGL.BloomLesson;

public partial class MainWindow : Window
{
    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 5.0f));

    private Shader _shader = null!;           // lighting shader: writes FragColor + BrightColor (two render targets)
    private Shader _shaderLight = null!;      // light cubes: same vertex shader, flat color, also writes BrightColor
    private Shader _shaderBlur = null!;       // two-pass Gaussian blur (horizontal / vertical)
    private Shader _shaderBloomFinal = null!; // scene + blurred brightness, tone mapping, gamma
    private int _cubeVao, _cubeVbo, _quadVao, _quadVbo;
    private int _woodTexture, _containerTexture;
    private int _hdrFbo, _rboDepth;
    private readonly int[] _colorBuffers = new int[2];
    private readonly int[] _pingpongFbo = new int[2];
    private readonly int[] _pingpongColorbuffers = new int[2];
    private bool _bloom = true;
    private float _exposure = 1.0f;

    // lighting info
    private readonly List<Vector3> _lightPositions =
    [
        new(0.0f, 0.5f, 1.5f),
        new(-4.0f, 0.5f, -3.0f),
        new(3.0f, 0.5f, 1.0f),
        new(-0.8f, 2.4f, -1.0f),
    ];

    private readonly List<Vector3> _lightColors =
    [
        new(5.0f, 5.0f, 5.0f),
        new(10.0f, 0.0f, 0.0f),
        new(0.0f, 0.0f, 15.0f),
        new(0.0f, 5.0f, 0.0f),
    ];

    private static readonly float[] CubeVertices =
    [
        // back face
        -1.0f, -1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 0.0f, 0.0f, // bottom-left
        1.0f,  1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 1.0f, 1.0f, // top-right
        1.0f, -1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 1.0f, 0.0f, // bottom-right
        1.0f,  1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 1.0f, 1.0f, // top-right
        -1.0f, -1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 0.0f, 0.0f, // bottom-left
        -1.0f,  1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 0.0f, 1.0f, // top-left
        // front face
        -1.0f, -1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 0.0f, 0.0f, // bottom-left
        1.0f, -1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 1.0f, 0.0f, // bottom-right
        1.0f,  1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 1.0f, 1.0f, // top-right
        1.0f,  1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 1.0f, 1.0f, // top-right
        -1.0f,  1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 0.0f, 1.0f, // top-left
        -1.0f, -1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 0.0f, 0.0f, // bottom-left
        // left face
        -1.0f,  1.0f,  1.0f, -1.0f,  0.0f,  0.0f, 1.0f, 0.0f, // top-right
        -1.0f,  1.0f, -1.0f, -1.0f,  0.0f,  0.0f, 1.0f, 1.0f, // top-left
        -1.0f, -1.0f, -1.0f, -1.0f,  0.0f,  0.0f, 0.0f, 1.0f, // bottom-left
        -1.0f, -1.0f, -1.0f, -1.0f,  0.0f,  0.0f, 0.0f, 1.0f, // bottom-left
        -1.0f, -1.0f,  1.0f, -1.0f,  0.0f,  0.0f, 0.0f, 0.0f, // bottom-right
        -1.0f,  1.0f,  1.0f, -1.0f,  0.0f,  0.0f, 1.0f, 0.0f, // top-right
        // right face
        1.0f,  1.0f,  1.0f,  1.0f,  0.0f,  0.0f, 1.0f, 0.0f, // top-left
        1.0f, -1.0f, -1.0f,  1.0f,  0.0f,  0.0f, 0.0f, 1.0f, // bottom-right
        1.0f,  1.0f, -1.0f,  1.0f,  0.0f,  0.0f, 1.0f, 1.0f, // top-right
        1.0f, -1.0f, -1.0f,  1.0f,  0.0f,  0.0f, 0.0f, 1.0f, // bottom-right
        1.0f,  1.0f,  1.0f,  1.0f,  0.0f,  0.0f, 1.0f, 0.0f, // top-left
        1.0f, -1.0f,  1.0f,  1.0f,  0.0f,  0.0f, 0.0f, 0.0f, // bottom-left
        // bottom face
        -1.0f, -1.0f, -1.0f,  0.0f, -1.0f,  0.0f, 0.0f, 1.0f, // top-right
        1.0f, -1.0f, -1.0f,  0.0f, -1.0f,  0.0f, 1.0f, 1.0f, // top-left
        1.0f, -1.0f,  1.0f,  0.0f, -1.0f,  0.0f, 1.0f, 0.0f, // bottom-left
        1.0f, -1.0f,  1.0f,  0.0f, -1.0f,  0.0f, 1.0f, 0.0f, // bottom-left
        -1.0f, -1.0f,  1.0f,  0.0f, -1.0f,  0.0f, 0.0f, 0.0f, // bottom-right
        -1.0f, -1.0f, -1.0f,  0.0f, -1.0f,  0.0f, 0.0f, 1.0f, // top-right
        // top face
        -1.0f,  1.0f, -1.0f,  0.0f,  1.0f,  0.0f, 0.0f, 1.0f, // top-left
        1.0f,  1.0f , 1.0f,  0.0f,  1.0f,  0.0f, 1.0f, 0.0f, // bottom-right
        1.0f,  1.0f, -1.0f,  0.0f,  1.0f,  0.0f, 1.0f, 1.0f, // top-right
        1.0f,  1.0f,  1.0f,  0.0f,  1.0f,  0.0f, 1.0f, 0.0f, // bottom-right
        -1.0f,  1.0f, -1.0f,  0.0f,  1.0f,  0.0f, 0.0f, 1.0f, // top-left
        -1.0f,  1.0f,  1.0f,  0.0f,  1.0f,  0.0f, 0.0f, 0.0f  // bottom-left
    ];
    private bool _initialized;
    private Vector2i _lastSize;
    private Vector2i _fboSize;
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

        // The key handler only sets flags; all GL work happens in Render.
        if (e.Key == Key.Space && !e.IsRepeat) _bloom = !_bloom;
    }

    private void Window_KeyUp(object sender, KeyEventArgs e) => _keys.Remove(e.Key);

    private void ProcessInput(TimeSpan delta)
    {
        float deltaTime = (float)delta.TotalSeconds;
        if (_keys.Contains(Key.W)) _camera.ProcessKeyboard(CameraMovement.Forward, deltaTime);
        if (_keys.Contains(Key.S)) _camera.ProcessKeyboard(CameraMovement.Backward, deltaTime);
        if (_keys.Contains(Key.A)) _camera.ProcessKeyboard(CameraMovement.Left, deltaTime);
        if (_keys.Contains(Key.D)) _camera.ProcessKeyboard(CameraMovement.Right, deltaTime);

        // the original changes the exposure by 0.001 per frame (Q: lower, E: higher); here 0.06 per second (= 0.001 at 60 FPS)
        if (_keys.Contains(Key.Q)) _exposure = MathF.Max(_exposure - 0.06f * deltaTime, 0.0f);
        if (_keys.Contains(Key.E)) _exposure += 0.06f * deltaTime;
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
        string S(string name) => Path.Combine(shaderDir, name);
        _shader = new Shader(S("bloom.vs"), S("bloom.fs"));
        _shaderLight = new Shader(S("bloom.vs"), S("light_box.fs"));
        _shaderBlur = new Shader(S("blur.vs"), S("blur.fs"));
        _shaderBloomFinal = new Shader(S("bloom_final.vs"), S("bloom_final.fs"));

        // cube VAO (36 vertices, 8 floats each: position, normal, texcoords)
        (_cubeVao, _cubeVbo) = CreateVertexArray(CubeVertices);

        // screen-filling quad (positions + texture coords) for the post-processing passes
        float[] quadVertices =
        [
            // positions        // texture Coords
            -1.0f,  1.0f, 0.0f, 0.0f, 1.0f,
            -1.0f, -1.0f, 0.0f, 0.0f, 0.0f,
             1.0f,  1.0f, 0.0f, 1.0f, 1.0f,
             1.0f, -1.0f, 0.0f, 1.0f, 0.0f,
        ];
        _quadVao = GL.GenVertexArray();
        _quadVbo = GL.GenBuffer();
        GL.BindVertexArray(_quadVao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _quadVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, quadVertices.Length * sizeof(float), quadVertices, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 5 * sizeof(float), 0);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 2, VertexAttribPointerType.Float, false, 5 * sizeof(float), 3 * sizeof(float));
        GL.BindVertexArray(0);

        // Load textures: note that we're loading the textures as SRGB textures.
        StbImage.stbi_set_flip_vertically_on_load(1);
        _woodTexture = LoadTexture("wood.png", gammaCorrection: true);
        _containerTexture = LoadTexture("container2.png", gammaCorrection: true);

        // configure floating point framebuffer
        _hdrFbo = GL.GenFramebuffer();
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _hdrFbo);
        // create 2 floating point color buffers (1 for normal rendering, other for brightness threshold values)
        GL.GenTextures(2, _colorBuffers);
        for (int i = 0; i < 2; i++)
        {
            ConfigureFloatTexture(_colorBuffers[i]);
            // attach texture to framebuffer
            GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0 + i,
                TextureTarget.Texture2D, _colorBuffers[i], 0);
        }
        // create and attach depth buffer (renderbuffer)
        _rboDepth = GL.GenRenderbuffer();
        GL.FramebufferRenderbuffer(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthAttachment,
            RenderbufferTarget.Renderbuffer, _rboDepth);
        // tell OpenGL which color attachments we'll use (of this framebuffer) for rendering
        GL.DrawBuffers(2, [DrawBuffersEnum.ColorAttachment0, DrawBuffersEnum.ColorAttachment1]);

        // ping-pong framebuffers for blurring
        GL.GenFramebuffers(2, _pingpongFbo);
        GL.GenTextures(2, _pingpongColorbuffers);
        for (int i = 0; i < 2; i++)
        {
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, _pingpongFbo[i]);
            ConfigureFloatTexture(_pingpongColorbuffers[i]);
            GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0,
                TextureTarget.Texture2D, _pingpongColorbuffers[i], 0);
        }

        // allocate the storage of all attachments (also called again when the control is resized),
        // then check that all three framebuffers are complete
        ResizeFramebufferAttachments(GlControl.PixelSize);
        foreach (int fbo in new[] { _hdrFbo, _pingpongFbo[0], _pingpongFbo[1] })
        {
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, fbo);
            if (GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer) != FramebufferErrorCode.FramebufferComplete)
                throw new InvalidOperationException("ERROR::FRAMEBUFFER:: Framebuffer is not complete!");
        }
        // GLWpfControl's framebuffer is NOT 0.
        GlControl.BindScreenFramebuffer();

        // Shader configuration.
        _shader.Use();
        _shader.SetInt("diffuseTexture", 0);
        _shaderBlur.Use();
        _shaderBlur.SetInt("image", 0);
        _shaderBloomFinal.Use();
        _shaderBloomFinal.SetInt("scene", 0);
        _shaderBloomFinal.SetInt("bloomBlur", 1);

        // Configure global OpenGL state.
        GL.Enable(EnableCap.DepthTest);
        _initialized = true;
    }

    // Floating point texture parameters (the storage is allocated in ResizeFramebufferAttachments).
    private static void ConfigureFloatTexture(int texture)
    {
        GL.BindTexture(TextureTarget.Texture2D, texture);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
        // we clamp to the edge as the blur filter would otherwise sample repeated texture values!
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
    }

    // (Re)allocates all floating point textures and the depth renderbuffer so that they match the size of the control in pixels.
    private void ResizeFramebufferAttachments(Vector2i size)
    {
        if (size.X == 0 || size.Y == 0)
            return;

        foreach (int texture in _colorBuffers.Concat(_pingpongColorbuffers))
        {
            GL.BindTexture(TextureTarget.Texture2D, texture);
            GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba16f, size.X, size.Y, 0,
                PixelFormat.Rgba, PixelType.Float, IntPtr.Zero);
        }
        GL.BindTexture(TextureTarget.Texture2D, 0);

        GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, _rboDepth);
        GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.DepthComponent, size.X, size.Y);
        GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, 0);
        _fboSize = size;
    }

    /// <summary>Creates a VAO/VBO for interleaved vertices: position (3), normal (3), texcoords (2).</summary>
    private static (int Vao, int Vbo) CreateVertexArray(float[] vertices)
    {
        int vao = GL.GenVertexArray();
        int vbo = GL.GenBuffer();
        GL.BindVertexArray(vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, vertices.Length * sizeof(float), vertices, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 8 * sizeof(float), 0);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, 8 * sizeof(float), 3 * sizeof(float));
        GL.EnableVertexAttribArray(2);
        GL.VertexAttribPointer(2, 2, VertexAttribPointerType.Float, false, 8 * sizeof(float), 6 * sizeof(float));
        GL.BindVertexArray(0);
        return (vao, vbo);
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        if (GlControl.PixelSize != _lastSize)
            _lastSize = GlControl.PixelSize;
        if (_lastSize.X == 0 || _lastSize.Y == 0)
            return; // nothing to render (the FBO attachments cannot have size 0)

        if (!_initialized)
            Initialize();

        ProcessInput(delta);
        if (_lastSize != _fboSize)
            ResizeFramebufferAttachments(_lastSize); // the control was resized: re-allocate the FBO attachments

        GL.Viewport(0, 0, _fboSize.X, _fboSize.Y);

        // 1. render scene into floating point framebuffer
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _hdrFbo);
        GL.ClearColor(0.0f, 0.0f, 0.0f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), (float)_fboSize.X / _fboSize.Y, 0.1f, 100.0f);
        Matrix4 view = _camera.GetViewMatrix();
        _shader.Use();
        _shader.SetMatrix4("projection", projection);
        _shader.SetMatrix4("view", view);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _woodTexture);
        // set lighting uniforms
        for (int i = 0; i < _lightPositions.Count; i++)
        {
            _shader.SetVector3($"lights[{i}].Position", _lightPositions[i]);
            _shader.SetVector3($"lights[{i}].Color", _lightColors[i]);
        }
        _shader.SetVector3("viewPos", _camera.Position);

        // Every transform below is written in the order the original GLM code applies it (translate, rotate, scale),
        // which in OpenTK's row-vector convention means the reverse multiplication order: scale * rotation * translation.
        Vector3 diagonal = Vector3.Normalize(new Vector3(1.0f, 0.0f, 1.0f));

        // create one large cube that acts as the floor
        DrawCube(Matrix4.CreateScale(12.5f, 0.5f, 12.5f) * Matrix4.CreateTranslation(0.0f, -1.0f, 0.0f));
        // then create multiple cubes as the scenery
        GL.BindTexture(TextureTarget.Texture2D, _containerTexture);
        DrawCube(Matrix4.CreateScale(0.5f) * Matrix4.CreateTranslation(0.0f, 1.5f, 0.0f));
        DrawCube(Matrix4.CreateScale(0.5f) * Matrix4.CreateTranslation(2.0f, 0.0f, 1.0f));
        DrawCube(Matrix4.CreateFromAxisAngle(diagonal, MathHelper.DegreesToRadians(60.0f))
                 * Matrix4.CreateTranslation(-1.0f, -1.0f, 2.0f));
        DrawCube(Matrix4.CreateScale(1.25f)
                 * Matrix4.CreateFromAxisAngle(diagonal, MathHelper.DegreesToRadians(23.0f))
                 * Matrix4.CreateTranslation(0.0f, 2.7f, 4.0f));
        DrawCube(Matrix4.CreateFromAxisAngle(diagonal, MathHelper.DegreesToRadians(124.0f))
                 * Matrix4.CreateTranslation(-2.0f, 1.0f, -3.0f));
        DrawCube(Matrix4.CreateScale(0.5f) * Matrix4.CreateTranslation(-3.0f, 0.0f, 0.0f));

        // finally show all the light sources as bright cubes
        _shaderLight.Use();
        _shaderLight.SetMatrix4("projection", projection);
        _shaderLight.SetMatrix4("view", view);
        for (int i = 0; i < _lightPositions.Count; i++)
        {
            Matrix4 model = Matrix4.CreateScale(0.25f) * Matrix4.CreateTranslation(_lightPositions[i]);
            _shaderLight.SetMatrix4("model", model);
            _shaderLight.SetVector3("lightColor", _lightColors[i]);
            RenderCube();
        }

        // 2. blur bright fragments with two-pass Gaussian Blur
        bool horizontal = true, firstIteration = true;
        const int amount = 10;
        _shaderBlur.Use();
        GL.ActiveTexture(TextureUnit.Texture0);
        for (int i = 0; i < amount; i++)
        {
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, _pingpongFbo[horizontal ? 1 : 0]);
            _shaderBlur.SetBool("horizontal", horizontal);
            // bind texture of other framebuffer (or the brightness texture of the scene if first iteration)
            GL.BindTexture(TextureTarget.Texture2D,
                firstIteration ? _colorBuffers[1] : _pingpongColorbuffers[horizontal ? 0 : 1]);
            RenderQuad();
            horizontal = !horizontal;
            firstIteration = false;
        }
        GlControl.BindScreenFramebuffer(); // not framebuffer 0!

        // 3. now render floating point color buffer to 2D quad and tonemap HDR colors to the control's (clamped) color range
        GL.Viewport(0, 0, _lastSize.X, _lastSize.Y);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
        _shaderBloomFinal.Use();
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _colorBuffers[0]);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, _pingpongColorbuffers[horizontal ? 0 : 1]); // = pingpongColorbuffers[!horizontal] of the original
        _shaderBloomFinal.SetBool("bloom", _bloom);
        _shaderBloomFinal.SetFloat("exposure", _exposure);
        RenderQuad();
        GL.ActiveTexture(TextureUnit.Texture0);
    }

    private void DrawCube(Matrix4 model)
    {
        _shader.SetMatrix4("model", model);
        RenderCube();
    }

    private void RenderCube()
    {
        GL.BindVertexArray(_cubeVao);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
        GL.BindVertexArray(0);
    }

    private void RenderQuad()
    {
        GL.BindVertexArray(_quadVao);
        GL.DrawArrays(PrimitiveType.TriangleStrip, 0, 4);
        GL.BindVertexArray(0);
    }

    private static int LoadTexture(string fileName, bool gammaCorrection)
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
        GL.TexImage2D(TextureTarget.Texture2D, 0, gammaCorrection ? PixelInternalFormat.SrgbAlpha : PixelInternalFormat.Rgba, image.Width, image.Height, 0,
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
        GL.DeleteVertexArray(_cubeVao);
        GL.DeleteBuffer(_cubeVbo);
        GL.DeleteVertexArray(_quadVao);
        GL.DeleteBuffer(_quadVbo);
        GL.DeleteTexture(_woodTexture);
        GL.DeleteTexture(_containerTexture);
        GL.DeleteTextures(2, _colorBuffers);
        GL.DeleteTextures(2, _pingpongColorbuffers);
        GL.DeleteRenderbuffer(_rboDepth);
        GL.DeleteFramebuffer(_hdrFbo);
        GL.DeleteFramebuffers(2, _pingpongFbo);
        _shader.Dispose();
        _shaderLight.Dispose();
        _shaderBlur.Dispose();
        _shaderBloomFinal.Dispose();
    }
}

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

namespace LearnOpenGL.SsaoLesson;

public partial class MainWindow : Window
{
    private const int KernelSize = 64;

    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 5.0f));

    private Shader _shaderGeometryPass = null!;
    private Shader _shaderLightingPass = null!;
    private Shader _shaderSsao = null!;
    private Shader _shaderSsaoBlur = null!;
    private Model? _backpack;
    private int _cubeVao, _cubeVbo, _quadVao, _quadVbo;
    private int _gBuffer, _gPosition, _gNormal, _gAlbedo, _rboDepth;
    private int _ssaoFbo, _ssaoBlurFbo, _ssaoColorBuffer, _ssaoColorBufferBlur;
    private int _noiseTexture;
    private readonly List<Vector3> _ssaoKernel = [];

    // lighting info
    private readonly Vector3 _lightPos = new(2.0f, 4.0f, -2.0f);
    private readonly Vector3 _lightColor = new(0.2f, 0.2f, 0.7f);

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

    private static float Lerp(float a, float b, float f) => a + f * (b - a);

    private void Initialize()
    {
        // Build and compile shaders.
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        string S(string name) => Path.Combine(shaderDir, name);
        _shaderGeometryPass = new Shader(S("ssao_geometry.vs"), S("ssao_geometry.fs"));
        _shaderLightingPass = new Shader(S("ssao.vs"), S("ssao_lighting.fs"));
        _shaderSsao = new Shader(S("ssao.vs"), S("ssao.fs"));
        _shaderSsaoBlur = new Shader(S("ssao.vs"), S("ssao_blur.fs"));

        // cube VAO (36 vertices, 8 floats each: position, normal, texcoords) = the room
        (_cubeVao, _cubeVbo) = CreateVertexArray(CubeVertices);

        // screen-filling quad (positions + texture coords)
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

        // configure g-buffer framebuffer
        _gBuffer = GL.GenFramebuffer();
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _gBuffer);
        _gPosition = CreateColorAttachment(FramebufferAttachment.ColorAttachment0, clampToEdge: true); // position color buffer
        _gNormal = CreateColorAttachment(FramebufferAttachment.ColorAttachment1, clampToEdge: false);  // normal color buffer
        _gAlbedo = CreateColorAttachment(FramebufferAttachment.ColorAttachment2, clampToEdge: false);  // color color buffer
        // tell OpenGL which color attachments we'll use (of this framebuffer) for rendering
        GL.DrawBuffers(3, [DrawBuffersEnum.ColorAttachment0, DrawBuffersEnum.ColorAttachment1, DrawBuffersEnum.ColorAttachment2]);
        // create and attach depth buffer (renderbuffer)
        _rboDepth = GL.GenRenderbuffer();
        GL.FramebufferRenderbuffer(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthAttachment,
            RenderbufferTarget.Renderbuffer, _rboDepth);

        // also create framebuffers to hold the SSAO processing stage and the blur stage
        _ssaoFbo = GL.GenFramebuffer();
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _ssaoFbo);
        _ssaoColorBuffer = CreateColorAttachment(FramebufferAttachment.ColorAttachment0, clampToEdge: false);
        _ssaoBlurFbo = GL.GenFramebuffer();
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _ssaoBlurFbo);
        _ssaoColorBufferBlur = CreateColorAttachment(FramebufferAttachment.ColorAttachment0, clampToEdge: false);

        // allocate the storage of all attachments (also called again when the control is resized),
        // then check that all three framebuffers are complete
        ResizeFramebufferAttachments(GlControl.PixelSize);
        foreach (int fbo in new[] { _gBuffer, _ssaoFbo, _ssaoBlurFbo })
        {
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, fbo);
            if (GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer) != FramebufferErrorCode.FramebufferComplete)
                throw new InvalidOperationException("ERROR::FRAMEBUFFER:: Framebuffer is not complete!");
        }
        // GLWpfControl's framebuffer is NOT 0.
        GlControl.BindScreenFramebuffer();

        // generate sample kernel (new Random(0): deterministic like the unseeded C++ default_random_engine, but not the same numbers)
        var random = new Random(0);
        for (int i = 0; i < KernelSize; i++)
        {
            var sample = new Vector3(
                random.NextSingle() * 2.0f - 1.0f,
                random.NextSingle() * 2.0f - 1.0f,
                random.NextSingle());
            sample = Vector3.Normalize(sample);
            sample *= random.NextSingle();
            float scale = (float)i / KernelSize;

            // scale samples s.t. they're more aligned to center of kernel
            scale = Lerp(0.1f, 1.0f, scale * scale);
            sample *= scale;
            _ssaoKernel.Add(sample);
        }

        // generate noise texture: 16 random rotation vectors (rotate around the z-axis in tangent space)
        var ssaoNoise = new float[16 * 3];
        for (int i = 0; i < 16; i++)
        {
            ssaoNoise[i * 3 + 0] = random.NextSingle() * 2.0f - 1.0f;
            ssaoNoise[i * 3 + 1] = random.NextSingle() * 2.0f - 1.0f;
            ssaoNoise[i * 3 + 2] = 0.0f;
        }
        _noiseTexture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, _noiseTexture);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba32f, 4, 4, 0, PixelFormat.Rgb, PixelType.Float, ssaoNoise);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);

        // Shader configuration.
        _shaderLightingPass.Use();
        _shaderLightingPass.SetInt("gPosition", 0);
        _shaderLightingPass.SetInt("gNormal", 1);
        _shaderLightingPass.SetInt("gAlbedo", 2);
        _shaderLightingPass.SetInt("ssao", 3);
        _shaderSsao.Use();
        _shaderSsao.SetInt("gPosition", 0);
        _shaderSsao.SetInt("gNormal", 1);
        _shaderSsao.SetInt("texNoise", 2);
        _shaderSsaoBlur.Use();
        _shaderSsaoBlur.SetInt("ssaoInput", 0);

        // Configure global OpenGL state.
        GL.Enable(EnableCap.DepthTest);
        _initialized = true;

        // load the model (the repository model is 'backpack'; it is not shipped with this project).
        StbImage.stbi_set_flip_vertically_on_load(1);
        string modelPath = Path.Combine(AppContext.BaseDirectory, "models", "backpack", "backpack.obj");
        if (!File.Exists(modelPath))
        {
            MessageBox.Show($"Model not found:\n{modelPath}\n\nDownload backpack.zip from learnopengl.com/data/models/backpack.zip and extract it to samples/resources/models/backpack/, then rebuild.",
                "SSAO", MessageBoxButton.OK, MessageBoxImage.Warning);
            return;
        }
        _backpack = new Model(modelPath);
    }

    // Creates a texture, sets nearest filtering and attaches it to the currently bound framebuffer.
    // The storage is allocated in ResizeFramebufferAttachments.
    private static int CreateColorAttachment(FramebufferAttachment attachment, bool clampToEdge)
    {
        int texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, texture);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
        if (clampToEdge)
        {
            // so that we never oversample position/depth values outside the texture's coordinate range
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
        }
        GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, attachment, TextureTarget.Texture2D, texture, 0);
        return texture;
    }

    // (Re)allocates the G-buffer, the two SSAO textures and the depth renderbuffer so that they match the control's size in pixels.
    private void ResizeFramebufferAttachments(Vector2i size)
    {
        if (size.X == 0 || size.Y == 0)
            return;

        foreach (int texture in new[] { _gPosition, _gNormal })
        {
            GL.BindTexture(TextureTarget.Texture2D, texture);
            GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba16f, size.X, size.Y, 0,
                PixelFormat.Rgba, PixelType.Float, IntPtr.Zero);
        }
        GL.BindTexture(TextureTarget.Texture2D, _gAlbedo);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba, size.X, size.Y, 0,
            PixelFormat.Rgba, PixelType.UnsignedByte, IntPtr.Zero);
        // the ambient occlusion result is a single grayscale value: only the red component is needed
        foreach (int texture in new[] { _ssaoColorBuffer, _ssaoColorBufferBlur })
        {
            GL.BindTexture(TextureTarget.Texture2D, texture);
            // (OpenTK's PixelInternalFormat enum has no member for the unsized GL_RED, but the numeric value is the same as PixelFormat.Red)
            GL.TexImage2D(TextureTarget.Texture2D, 0, (PixelInternalFormat)PixelFormat.Red, size.X, size.Y, 0,
                PixelFormat.Red, PixelType.Float, IntPtr.Zero);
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
            ResizeFramebufferAttachments(_lastSize); // the control was resized: re-allocate the attachments

        GL.Viewport(0, 0, _fboSize.X, _fboSize.Y);
        GL.ClearColor(0.0f, 0.0f, 0.0f, 1.0f);

        // 1. geometry pass: render scene's geometry/color data into gbuffer
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _gBuffer);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), (float)_fboSize.X / _fboSize.Y, 0.1f, 50.0f);
        Matrix4 view = _camera.GetViewMatrix();
        _shaderGeometryPass.Use();
        _shaderGeometryPass.SetMatrix4("projection", projection);
        _shaderGeometryPass.SetMatrix4("view", view);
        // room cube (scale, then translate = order of application with row vectors)
        Matrix4 model = Matrix4.CreateScale(7.5f) * Matrix4.CreateTranslation(0.0f, 7.0f, 0.0f);
        _shaderGeometryPass.SetMatrix4("model", model);
        _shaderGeometryPass.SetBool("invertedNormals", true); // invert normals as we're inside the cube
        RenderCube();
        _shaderGeometryPass.SetBool("invertedNormals", false);
        // backpack model on the floor (GLM: translate, rotate -> OpenTK: rotation * translation)
        if (_backpack is not null)
        {
            model = Matrix4.CreateRotationX(MathHelper.DegreesToRadians(-90.0f)) * Matrix4.CreateTranslation(0.0f, 0.5f, 0.0f);
            _shaderGeometryPass.SetMatrix4("model", model);
            _backpack.Draw(_shaderGeometryPass);
        }

        // 2. generate SSAO texture
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _ssaoFbo);
        GL.Clear(ClearBufferMask.ColorBufferBit);
        _shaderSsao.Use();
        // Send kernel + rotation
        for (int i = 0; i < KernelSize; i++)
            _shaderSsao.SetVector3($"samples[{i}]", _ssaoKernel[i]);
        _shaderSsao.SetMatrix4("projection", projection);
        _shaderSsao.SetVector2("noiseScale", new Vector2(_fboSize.X / 4.0f, _fboSize.Y / 4.0f)); // tile the 4x4 noise texture over the whole control
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _gPosition);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, _gNormal);
        GL.ActiveTexture(TextureUnit.Texture2);
        GL.BindTexture(TextureTarget.Texture2D, _noiseTexture);
        RenderQuad();

        // 3. blur SSAO texture to remove noise
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _ssaoBlurFbo);
        GL.Clear(ClearBufferMask.ColorBufferBit);
        _shaderSsaoBlur.Use();
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _ssaoColorBuffer);
        RenderQuad();
        GlControl.BindScreenFramebuffer(); // not framebuffer 0!

        // 4. lighting pass: traditional deferred Blinn-Phong lighting with added screen-space ambient occlusion
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
        _shaderLightingPass.Use();
        // send light relevant uniforms: the lighting happens in view space, so the light position is transformed by the view matrix
        Vector3 lightPosView = (new Vector4(_lightPos, 1.0f) * view).Xyz;
        _shaderLightingPass.SetVector3("light.Position", lightPosView);
        _shaderLightingPass.SetVector3("light.Color", _lightColor);
        // Update attenuation parameters
        const float linear = 0.09f;
        const float quadratic = 0.032f;
        _shaderLightingPass.SetFloat("light.Linear", linear);
        _shaderLightingPass.SetFloat("light.Quadratic", quadratic);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _gPosition);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, _gNormal);
        GL.ActiveTexture(TextureUnit.Texture2);
        GL.BindTexture(TextureTarget.Texture2D, _gAlbedo);
        GL.ActiveTexture(TextureUnit.Texture3); // add extra SSAO texture to lighting pass
        GL.BindTexture(TextureTarget.Texture2D, _ssaoColorBufferBlur);
        RenderQuad();
        GL.ActiveTexture(TextureUnit.Texture0);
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

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        StopMouseCapture();
        if (!_initialized)
            return;

        GlControl.Context?.MakeCurrent();
        _backpack?.Dispose();
        GL.DeleteVertexArray(_cubeVao);
        GL.DeleteBuffer(_cubeVbo);
        GL.DeleteVertexArray(_quadVao);
        GL.DeleteBuffer(_quadVbo);
        GL.DeleteTextures(6, [_gPosition, _gNormal, _gAlbedo, _ssaoColorBuffer, _ssaoColorBufferBlur, _noiseTexture]);
        GL.DeleteRenderbuffer(_rboDepth);
        GL.DeleteFramebuffers(3, [_gBuffer, _ssaoFbo, _ssaoBlurFbo]);
        _shaderGeometryPass.Dispose();
        _shaderLightingPass.Dispose();
        _shaderSsao.Dispose();
        _shaderSsaoBlur.Dispose();
    }
}

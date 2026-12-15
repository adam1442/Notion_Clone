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

namespace LearnOpenGL.DeferredShadingLesson;

public partial class MainWindow : Window
{
    private const int NrLights = 32;

    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 5.0f));

    private Shader _shaderGeometryPass = null!;
    private Shader _shaderLightingPass = null!;        // 8.1: every light is evaluated for every pixel
    private Shader _shaderLightingPassVolumes = null!; // 8.2: the same, but with the light volume radius check
    private Shader _shaderLightBox = null!;
    private Model? _backpack;
    private int _cubeVao, _cubeVbo, _quadVao, _quadVbo;
    private int _gBuffer, _gPosition, _gNormal, _gAlbedoSpec, _rboDepth;
    private bool _useVolumes;

    private readonly List<Vector3> _objectPositions =
    [
        new(-3.0f, -0.5f, -3.0f),
        new(0.0f, -0.5f, -3.0f),
        new(3.0f, -0.5f, -3.0f),
        new(-3.0f, -0.5f, 0.0f),
        new(0.0f, -0.5f, 0.0f),
        new(3.0f, -0.5f, 0.0f),
        new(-3.0f, -0.5f, 3.0f),
        new(0.0f, -0.5f, 3.0f),
        new(3.0f, -0.5f, 3.0f),
    ];

    private readonly List<Vector3> _lightPositions = [];
    private readonly List<Vector3> _lightColors = [];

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
        if (e.Key == Key.V && !e.IsRepeat) _useVolumes = !_useVolumes;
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
        // Build and compile shaders.
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        string S(string name) => Path.Combine(shaderDir, name);
        _shaderGeometryPass = new Shader(S("g_buffer.vs"), S("g_buffer.fs"));
        _shaderLightingPass = new Shader(S("deferred_shading.vs"), S("deferred_shading.fs"));
        _shaderLightingPassVolumes = new Shader(S("deferred_shading.vs"), S("deferred_shading_volumes.fs"));
        _shaderLightBox = new Shader(S("deferred_light_box.vs"), S("deferred_light_box.fs"));

        // cube VAO (36 vertices, 8 floats each: position, normal, texcoords)
        (_cubeVao, _cubeVbo) = CreateVertexArray(CubeVertices);

        // screen-filling quad (positions + texture coords) for the lighting pass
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
        // position color buffer
        _gPosition = CreateGBufferTexture(FramebufferAttachment.ColorAttachment0);
        // normal color buffer
        _gNormal = CreateGBufferTexture(FramebufferAttachment.ColorAttachment1);
        // color + specular color buffer
        _gAlbedoSpec = CreateGBufferTexture(FramebufferAttachment.ColorAttachment2);
        // tell OpenGL which color attachments we'll use (of this framebuffer) for rendering
        GL.DrawBuffers(3, [DrawBuffersEnum.ColorAttachment0, DrawBuffersEnum.ColorAttachment1, DrawBuffersEnum.ColorAttachment2]);
        // create and attach depth buffer (renderbuffer)
        _rboDepth = GL.GenRenderbuffer();
        GL.FramebufferRenderbuffer(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthStencilAttachment,
            RenderbufferTarget.Renderbuffer, _rboDepth);

        // allocate the storage of all attachments (also called again when the control is resized),
        // then check if the framebuffer is complete
        ResizeFramebufferAttachments(GlControl.PixelSize);
        if (GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer) != FramebufferErrorCode.FramebufferComplete)
            throw new InvalidOperationException("ERROR::FRAMEBUFFER:: G-buffer framebuffer is not complete!");
        // GLWpfControl's framebuffer is NOT 0.
        GlControl.BindScreenFramebuffer();

        // lighting info: slightly random positions and colors (note: .NET's Random(13) does not give the same numbers as C's srand(13)/rand())
        var random = new Random(13);
        for (int i = 0; i < NrLights; i++)
        {
            // calculate slightly random offsets
            float xPos = (float)((random.Next(100) / 100.0) * 6.0 - 3.0);
            float yPos = (float)((random.Next(100) / 100.0) * 6.0 - 4.0);
            float zPos = (float)((random.Next(100) / 100.0) * 6.0 - 3.0);
            _lightPositions.Add(new Vector3(xPos, yPos, zPos));
            // also calculate random color
            float rColor = (float)((random.Next(100) / 200.0f) + 0.5); // between 0.5 and 1.
            float gColor = (float)((random.Next(100) / 200.0f) + 0.5); // between 0.5 and 1.
            float bColor = (float)((random.Next(100) / 200.0f) + 0.5); // between 0.5 and 1.
            _lightColors.Add(new Vector3(rColor, gColor, bColor));
        }

        // Shader configuration.
        foreach (Shader lightingShader in new[] { _shaderLightingPass, _shaderLightingPassVolumes })
        {
            lightingShader.Use();
            lightingShader.SetInt("gPosition", 0);
            lightingShader.SetInt("gNormal", 1);
            lightingShader.SetInt("gAlbedoSpec", 2);
        }

        // Configure global OpenGL state.
        GL.Enable(EnableCap.DepthTest);
        _initialized = true;

        // load the model (the repository model is 'backpack'; it is not shipped with this project).
        StbImage.stbi_set_flip_vertically_on_load(1);
        string modelPath = Path.Combine(AppContext.BaseDirectory, "models", "backpack", "backpack.obj");
        if (!File.Exists(modelPath))
        {
            MessageBox.Show($"Model not found:\n{modelPath}\n\nDownload backpack.zip from learnopengl.com/data/models/backpack.zip and extract it to samples/resources/models/backpack/, then rebuild.",
                "Deferred shading", MessageBoxButton.OK, MessageBoxImage.Warning);
            return;
        }
        _backpack = new Model(modelPath);
    }

    // Creates one G-buffer color attachment. Position and normal need high precision (16-bit float, RGBA16F rather than RGB16F
    // because GPUs prefer 4-component formats); albedo + specular are fine with 8 bits per component.
    private static int CreateGBufferTexture(FramebufferAttachment attachment)
    {
        int texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, texture);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
        GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, attachment, TextureTarget.Texture2D, texture, 0);
        return texture;
    }

    // (Re)allocates the G-buffer textures and the depth renderbuffer so that they match the size of the control in pixels.
    private void ResizeFramebufferAttachments(Vector2i size)
    {
        if (size.X == 0 || size.Y == 0)
            return;

        GL.BindTexture(TextureTarget.Texture2D, _gPosition);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba16f, size.X, size.Y, 0,
            PixelFormat.Rgba, PixelType.Float, IntPtr.Zero);
        GL.BindTexture(TextureTarget.Texture2D, _gNormal);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba16f, size.X, size.Y, 0,
            PixelFormat.Rgba, PixelType.Float, IntPtr.Zero);
        GL.BindTexture(TextureTarget.Texture2D, _gAlbedoSpec);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba, size.X, size.Y, 0,
            PixelFormat.Rgba, PixelType.UnsignedByte, IntPtr.Zero);
        GL.BindTexture(TextureTarget.Texture2D, 0);

        // Depth24Stencil8 (like the control's own framebuffer) so that the depth blit below has matching formats on both sides.
        GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, _rboDepth);
        GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.Depth24Stencil8, size.X, size.Y);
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
            ResizeFramebufferAttachments(_lastSize); // the control was resized: re-allocate the G-buffer attachments

        GL.Viewport(0, 0, _fboSize.X, _fboSize.Y);
        GL.ClearColor(0.0f, 0.0f, 0.0f, 1.0f);

        // 1. geometry pass: render scene's geometry/color data into gbuffer
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _gBuffer);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), (float)_fboSize.X / _fboSize.Y, 0.1f, 100.0f);
        Matrix4 view = _camera.GetViewMatrix();
        _shaderGeometryPass.Use();
        _shaderGeometryPass.SetMatrix4("projection", projection);
        _shaderGeometryPass.SetMatrix4("view", view);
        if (_backpack is not null)
        {
            foreach (Vector3 position in _objectPositions)
            {
                // scale, then translate = order of application with row vectors
                Matrix4 model = Matrix4.CreateScale(0.25f) * Matrix4.CreateTranslation(position);
                _shaderGeometryPass.SetMatrix4("model", model);
                _backpack.Draw(_shaderGeometryPass);
            }
        }
        GlControl.BindScreenFramebuffer(); // not framebuffer 0!

        // 2. lighting pass: calculate lighting by iterating over a screen filled quad pixel-by-pixel using the gbuffer's content.
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
        Shader lighting = _useVolumes ? _shaderLightingPassVolumes : _shaderLightingPass;
        lighting.Use();
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _gPosition);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, _gNormal);
        GL.ActiveTexture(TextureUnit.Texture2);
        GL.BindTexture(TextureTarget.Texture2D, _gAlbedoSpec);
        // send light relevant uniforms
        for (int i = 0; i < _lightPositions.Count; i++)
        {
            lighting.SetVector3($"lights[{i}].Position", _lightPositions[i]);
            lighting.SetVector3($"lights[{i}].Color", _lightColors[i]);
            // update attenuation parameters and calculate radius
            const float constant = 1.0f; // note that we don't send this to the shader, we assume it is always 1.0 (in our case)
            const float linear = 0.7f;
            const float quadratic = 1.8f;
            lighting.SetFloat($"lights[{i}].Linear", linear);
            lighting.SetFloat($"lights[{i}].Quadratic", quadratic);
            if (_useVolumes)
            {
                // then calculate radius of light volume/sphere
                Vector3 color = _lightColors[i];
                float maxBrightness = MathF.Max(MathF.Max(color.X, color.Y), color.Z);
                float radius = (-linear + MathF.Sqrt(linear * linear - 4 * quadratic * (constant - (256.0f / 5.0f) * maxBrightness)))
                               / (2.0f * quadratic);
                lighting.SetFloat($"lights[{i}].Radius", radius);
            }
        }
        lighting.SetVector3("viewPos", _camera.Position);
        // finally render quad
        RenderQuad();
        GL.ActiveTexture(TextureUnit.Texture0);

        // 2.5. copy content of geometry's depth buffer to the control's depth buffer
        GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, _gBuffer);
        GL.BindFramebuffer(FramebufferTarget.DrawFramebuffer, GlControl.Framebuffer); // write to the control's framebuffer (not 0)
        GL.BlitFramebuffer(0, 0, _fboSize.X, _fboSize.Y, 0, 0, _lastSize.X, _lastSize.Y,
            ClearBufferMask.DepthBufferBit, BlitFramebufferFilter.Nearest);
        GlControl.BindScreenFramebuffer();

        // 3. render lights on top of scene
        _shaderLightBox.Use();
        _shaderLightBox.SetMatrix4("projection", projection);
        _shaderLightBox.SetMatrix4("view", view);
        for (int i = 0; i < _lightPositions.Count; i++)
        {
            Matrix4 model = Matrix4.CreateScale(0.125f) * Matrix4.CreateTranslation(_lightPositions[i]);
            _shaderLightBox.SetMatrix4("model", model);
            _shaderLightBox.SetVector3("lightColor", _lightColors[i]);
            RenderCube();
        }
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
        GL.DeleteTextures(3, [_gPosition, _gNormal, _gAlbedoSpec]);
        GL.DeleteRenderbuffer(_rboDepth);
        GL.DeleteFramebuffer(_gBuffer);
        _shaderGeometryPass.Dispose();
        _shaderLightingPass.Dispose();
        _shaderLightingPassVolumes.Dispose();
        _shaderLightBox.Dispose();
    }
}

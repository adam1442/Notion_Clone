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

namespace LearnOpenGL.PointShadowsLesson;

public partial class MainWindow : Window
{
    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 3.0f));
    private const int ShadowWidth = 1024, ShadowHeight = 1024;

    private Shader _shader = null!;            // lighting + omnidirectional shadow shader
    private Shader _simpleDepthShader = null!; // vertex + geometry + fragment shader that fills the depth cubemap
    private int _cubeVao, _cubeVbo;
    private int _woodTexture, _depthMapFbo, _depthCubemap;
    private bool _shadows = true;
    private float _elapsed;                    // replaces glfwGetTime(): sum of the Render event's TimeSpan deltas

    // lighting info (z is animated in Render)
    private Vector3 _lightPos = Vector3.Zero;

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
        if (e.Key == Key.Space && !e.IsRepeat) _shadows = !_shadows;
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
        _shader = new Shader(S("point_shadows.vs"), S("point_shadows.fs"));
        _simpleDepthShader = new Shader(S("point_shadows_depth.vs"), S("point_shadows_depth.fs"), S("point_shadows_depth.gs"));

        // cube VAO (36 vertices, 8 floats each: position, normal, texcoords)
        (_cubeVao, _cubeVbo) = CreateVertexArray(CubeVertices);

        // Load textures.
        StbImage.stbi_set_flip_vertically_on_load(1);
        _woodTexture = LoadTexture("wood.png");

        // Configure depth map FBO.
        _depthMapFbo = GL.GenFramebuffer();
        // create depth cubemap texture
        _depthCubemap = GL.GenTexture();
        GL.BindTexture(TextureTarget.TextureCubeMap, _depthCubemap);
        for (int i = 0; i < 6; ++i)
            GL.TexImage2D(TextureTarget.TextureCubeMapPositiveX + i, 0, PixelInternalFormat.DepthComponent,
                ShadowWidth, ShadowHeight, 0, PixelFormat.DepthComponent, PixelType.Float, IntPtr.Zero);
        GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
        GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest);
        GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapR, (int)TextureWrapMode.ClampToEdge);
        // attach depth texture as FBO's depth buffer (the whole cubemap: the geometry shader picks the face with gl_Layer)
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _depthMapFbo);
        GL.FramebufferTexture(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthAttachment, _depthCubemap, 0);
        GL.DrawBuffer(DrawBufferMode.None);
        GL.ReadBuffer(ReadBufferMode.None);
        if (GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer) != FramebufferErrorCode.FramebufferComplete)
            throw new InvalidOperationException("ERROR::FRAMEBUFFER:: Depth cubemap framebuffer is not complete!");
        // GLWpfControl's framebuffer is NOT 0.
        GlControl.BindScreenFramebuffer();

        // Shader configuration.
        _shader.Use();
        _shader.SetInt("diffuseTexture", 0);
        _shader.SetInt("depthMap", 1);

        // Configure global OpenGL state.
        GL.Enable(EnableCap.DepthTest);
        GL.Enable(EnableCap.CullFace);
        _initialized = true;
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
        if (!_initialized)
            Initialize();

        ProcessInput(delta);
        _elapsed += (float)delta.TotalSeconds;
        if (GlControl.PixelSize != _lastSize)
            _lastSize = GlControl.PixelSize;
        if (_lastSize.X == 0 || _lastSize.Y == 0)
            return;

        // move light position over time
        _lightPos.Z = MathF.Sin(_elapsed * 0.5f) * 3.0f;

        GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

        // 0. create depth cubemap transformation matrices
        float nearPlane = 1.0f;
        float farPlane = 25.0f;
        Matrix4 shadowProj = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(90.0f), (float)ShadowWidth / ShadowHeight, nearPlane, farPlane);
        // GLM: shadowProj * lookAt(...). OpenTK (row vectors): lookAt(...) * shadowProj, uploaded without transpose.
        Matrix4[] shadowTransforms =
        [
            Matrix4.LookAt(_lightPos, _lightPos + new Vector3( 1.0f,  0.0f,  0.0f), new Vector3(0.0f, -1.0f,  0.0f)) * shadowProj,
            Matrix4.LookAt(_lightPos, _lightPos + new Vector3(-1.0f,  0.0f,  0.0f), new Vector3(0.0f, -1.0f,  0.0f)) * shadowProj,
            Matrix4.LookAt(_lightPos, _lightPos + new Vector3( 0.0f,  1.0f,  0.0f), new Vector3(0.0f,  0.0f,  1.0f)) * shadowProj,
            Matrix4.LookAt(_lightPos, _lightPos + new Vector3( 0.0f, -1.0f,  0.0f), new Vector3(0.0f,  0.0f, -1.0f)) * shadowProj,
            Matrix4.LookAt(_lightPos, _lightPos + new Vector3( 0.0f,  0.0f,  1.0f), new Vector3(0.0f, -1.0f,  0.0f)) * shadowProj,
            Matrix4.LookAt(_lightPos, _lightPos + new Vector3( 0.0f,  0.0f, -1.0f), new Vector3(0.0f, -1.0f,  0.0f)) * shadowProj,
        ];

        // 1. render scene to depth cubemap
        GL.Viewport(0, 0, ShadowWidth, ShadowHeight);
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _depthMapFbo);
        GL.Clear(ClearBufferMask.DepthBufferBit);
        _simpleDepthShader.Use();
        for (int i = 0; i < 6; ++i)
            _simpleDepthShader.SetMatrix4($"shadowMatrices[{i}]", shadowTransforms[i]);
        _simpleDepthShader.SetFloat("far_plane", farPlane);
        _simpleDepthShader.SetVector3("lightPos", _lightPos);
        RenderScene(_simpleDepthShader);
        GlControl.BindScreenFramebuffer(); // not framebuffer 0!

        // 2. render scene as normal
        GL.Viewport(0, 0, _lastSize.X, _lastSize.Y);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
        _shader.Use();
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), (float)_lastSize.X / _lastSize.Y, 0.1f, 100.0f);
        Matrix4 view = _camera.GetViewMatrix();
        _shader.SetMatrix4("projection", projection);
        _shader.SetMatrix4("view", view);
        // set lighting uniforms
        _shader.SetVector3("lightPos", _lightPos);
        _shader.SetVector3("viewPos", _camera.Position);
        _shader.SetBool("shadows", _shadows); // enable/disable shadows by pressing 'SPACE'
        _shader.SetFloat("far_plane", farPlane);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _woodTexture);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.TextureCubeMap, _depthCubemap);
        RenderScene(_shader);
    }

    /// <summary>Renders the 3D scene: a big room cube (seen from the inside) and five cubes (scale, rotate, translate = order of application).</summary>
    private void RenderScene(Shader shader)
    {
        // room cube
        Matrix4 model = Matrix4.CreateScale(5.0f);
        shader.SetMatrix4("model", model);
        GL.Disable(EnableCap.CullFace); // we render 'inside' the cube instead of the usual 'outside', which throws off the normal culling methods.
        shader.SetInt("reverse_normals", 1); // a small hack to invert normals when drawing the cube from the inside so lighting still works.
        RenderCube();
        shader.SetInt("reverse_normals", 0); // and of course disable it
        GL.Enable(EnableCap.CullFace);

        // cubes
        model = Matrix4.CreateScale(0.5f) * Matrix4.CreateTranslation(4.0f, -3.5f, 0.0f);
        shader.SetMatrix4("model", model);
        RenderCube();

        model = Matrix4.CreateScale(0.75f) * Matrix4.CreateTranslation(2.0f, 3.0f, 1.0f);
        shader.SetMatrix4("model", model);
        RenderCube();

        model = Matrix4.CreateScale(0.5f) * Matrix4.CreateTranslation(-3.0f, -1.0f, 0.0f);
        shader.SetMatrix4("model", model);
        RenderCube();

        model = Matrix4.CreateScale(0.5f) * Matrix4.CreateTranslation(-1.5f, 1.0f, 1.5f);
        shader.SetMatrix4("model", model);
        RenderCube();

        model = Matrix4.CreateScale(0.75f)
                * Matrix4.CreateFromAxisAngle(Vector3.Normalize(new Vector3(1.0f, 0.0f, 1.0f)), MathHelper.DegreesToRadians(60.0f))
                * Matrix4.CreateTranslation(-1.5f, 2.0f, -3.0f);
        shader.SetMatrix4("model", model);
        RenderCube();
    }

    private void RenderCube()
    {
        GL.BindVertexArray(_cubeVao);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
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
        GL.DeleteVertexArray(_cubeVao);
        GL.DeleteBuffer(_cubeVbo);
        GL.DeleteTexture(_woodTexture);
        GL.DeleteTexture(_depthCubemap);
        GL.DeleteFramebuffer(_depthMapFbo);
        _shader.Dispose();
        _simpleDepthShader.Dispose();
    }
}

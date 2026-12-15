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

namespace LearnOpenGL.MultipleLightsLesson;

public partial class MainWindow : Window
{
    // Position (3 floats) + normal (3 floats) + texture coordinates (2 floats) per vertex.
    private readonly float[] _vertices =
    [
        -0.5f, -0.5f, -0.5f, 0.0f, 0.0f, -1.0f, 0.0f, 0.0f,
        0.5f, -0.5f, -0.5f, 0.0f, 0.0f, -1.0f, 1.0f, 0.0f,
        0.5f, 0.5f, -0.5f, 0.0f, 0.0f, -1.0f, 1.0f, 1.0f,
        0.5f, 0.5f, -0.5f, 0.0f, 0.0f, -1.0f, 1.0f, 1.0f,
        -0.5f, 0.5f, -0.5f, 0.0f, 0.0f, -1.0f, 0.0f, 1.0f,
        -0.5f, -0.5f, -0.5f, 0.0f, 0.0f, -1.0f, 0.0f, 0.0f,

        -0.5f, -0.5f, 0.5f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f,
        0.5f, -0.5f, 0.5f, 0.0f, 0.0f, 1.0f, 1.0f, 0.0f,
        0.5f, 0.5f, 0.5f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f,
        0.5f, 0.5f, 0.5f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f,
        -0.5f, 0.5f, 0.5f, 0.0f, 0.0f, 1.0f, 0.0f, 1.0f,
        -0.5f, -0.5f, 0.5f, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f,

        -0.5f, 0.5f, 0.5f, -1.0f, 0.0f, 0.0f, 1.0f, 0.0f,
        -0.5f, 0.5f, -0.5f, -1.0f, 0.0f, 0.0f, 1.0f, 1.0f,
        -0.5f, -0.5f, -0.5f, -1.0f, 0.0f, 0.0f, 0.0f, 1.0f,
        -0.5f, -0.5f, -0.5f, -1.0f, 0.0f, 0.0f, 0.0f, 1.0f,
        -0.5f, -0.5f, 0.5f, -1.0f, 0.0f, 0.0f, 0.0f, 0.0f,
        -0.5f, 0.5f, 0.5f, -1.0f, 0.0f, 0.0f, 1.0f, 0.0f,

        0.5f, 0.5f, 0.5f, 1.0f, 0.0f, 0.0f, 1.0f, 0.0f,
        0.5f, 0.5f, -0.5f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f,
        0.5f, -0.5f, -0.5f, 1.0f, 0.0f, 0.0f, 0.0f, 1.0f,
        0.5f, -0.5f, -0.5f, 1.0f, 0.0f, 0.0f, 0.0f, 1.0f,
        0.5f, -0.5f, 0.5f, 1.0f, 0.0f, 0.0f, 0.0f, 0.0f,
        0.5f, 0.5f, 0.5f, 1.0f, 0.0f, 0.0f, 1.0f, 0.0f,

        -0.5f, -0.5f, -0.5f, 0.0f, -1.0f, 0.0f, 0.0f, 1.0f,
        0.5f, -0.5f, -0.5f, 0.0f, -1.0f, 0.0f, 1.0f, 1.0f,
        0.5f, -0.5f, 0.5f, 0.0f, -1.0f, 0.0f, 1.0f, 0.0f,
        0.5f, -0.5f, 0.5f, 0.0f, -1.0f, 0.0f, 1.0f, 0.0f,
        -0.5f, -0.5f, 0.5f, 0.0f, -1.0f, 0.0f, 0.0f, 0.0f,
        -0.5f, -0.5f, -0.5f, 0.0f, -1.0f, 0.0f, 0.0f, 1.0f,

        -0.5f, 0.5f, -0.5f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f,
        0.5f, 0.5f, -0.5f, 0.0f, 1.0f, 0.0f, 1.0f, 1.0f,
        0.5f, 0.5f, 0.5f, 0.0f, 1.0f, 0.0f, 1.0f, 0.0f,
        0.5f, 0.5f, 0.5f, 0.0f, 1.0f, 0.0f, 1.0f, 0.0f,
        -0.5f, 0.5f, 0.5f, 0.0f, 1.0f, 0.0f, 0.0f, 0.0f,
        -0.5f, 0.5f, -0.5f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f,
    ];

    // World-space positions of the 10 containers.
    private readonly Vector3[] _cubePositions =
    [
        new( 0.0f,  0.0f,  0.0f), new( 2.0f,  5.0f, -15.0f),
        new(-1.5f, -2.2f, -2.5f), new(-3.8f, -2.0f, -12.3f),
        new( 2.4f, -0.4f, -3.5f), new(-1.7f,  3.0f, -7.5f),
        new( 1.3f, -2.0f, -2.5f), new( 1.5f,  2.0f, -2.5f),
        new( 1.5f,  0.2f, -1.5f), new(-1.3f,  1.0f, -1.5f),
    ];

    // World-space positions of the 4 point lights.
    private readonly Vector3[] _pointLightPositions =
    [
        new( 0.7f,  0.2f,   2.0f),
        new( 2.3f, -3.3f,  -4.0f),
        new(-4.0f,  2.0f, -12.0f),
        new( 0.0f,  0.0f,  -3.0f),
    ];

    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 3.0f));
    private int _vbo, _cubeVao, _lightCubeVao, _diffuseMap, _specularMap;
    private Shader _lightingShader = null!;
    private Shader _lightCubeShader = null!;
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
        _lightingShader = new Shader(Path.Combine(shaderDir, "multiple_lights.vs"), Path.Combine(shaderDir, "multiple_lights.fs"));
        _lightCubeShader = new Shader(Path.Combine(shaderDir, "light_cube.vs"), Path.Combine(shaderDir, "light_cube.fs"));

        _vbo = GL.GenBuffer();
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, _vertices.Length * sizeof(float), _vertices, BufferUsageHint.StaticDraw);

        // The container's VAO: position (0), normal (1) and texture coordinates (2); stride = 8 floats.
        _cubeVao = GL.GenVertexArray();
        GL.BindVertexArray(_cubeVao);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 8 * sizeof(float), 0);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, 8 * sizeof(float), 3 * sizeof(float));
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(2, 2, VertexAttribPointerType.Float, false, 8 * sizeof(float), 6 * sizeof(float));
        GL.EnableVertexAttribArray(2);

        // The lamp's VAO: same VBO (the container vertices already describe a cube), only the position attribute is needed.
        _lightCubeVao = GL.GenVertexArray();
        GL.BindVertexArray(_lightCubeVao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 8 * sizeof(float), 0);
        GL.EnableVertexAttribArray(0);

        // Load the textures (the image is flipped so that (0,0) is the bottom-left corner, like OpenGL expects).
        StbImage.stbi_set_flip_vertically_on_load(1);
        _diffuseMap = LoadTexture("container2.png");
        _specularMap = LoadTexture("container2_specular.png");

        // Shader configuration: material.diffuse -> texture unit 0, material.specular -> texture unit 1.
        _lightingShader.Use();
        _lightingShader.SetInt("material.diffuse", 0);
        _lightingShader.SetInt("material.specular", 1);

        GL.Enable(EnableCap.DepthTest);
        _initialized = true;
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

        float aspectRatio = _lastSize.Y == 0 ? 1.0f : (float)_lastSize.X / _lastSize.Y;
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), aspectRatio, 0.1f, 100.0f);
        Matrix4 view = _camera.GetViewMatrix();

        // Be sure to activate the shader when setting uniforms / drawing objects.
        _lightingShader.Use();
        _lightingShader.SetVector3("viewPos", _camera.Position);
        _lightingShader.SetFloat("material.shininess", 32.0f);

        // Directional light.
        _lightingShader.SetVector3("dirLight.direction", -0.2f, -1.0f, -0.3f);
        _lightingShader.SetVector3("dirLight.ambient", 0.05f, 0.05f, 0.05f);
        _lightingShader.SetVector3("dirLight.diffuse", 0.4f, 0.4f, 0.4f);
        _lightingShader.SetVector3("dirLight.specular", 0.5f, 0.5f, 0.5f);

        // The 4 point lights: an array of structs is set element by element ("pointLights[i].member").
        for (int i = 0; i < _pointLightPositions.Length; i++)
            SetPointLight(i, _pointLightPositions[i]);

        // Spotlight (the flashlight): glued to the camera.
        _lightingShader.SetVector3("spotLight.position", _camera.Position);
        _lightingShader.SetVector3("spotLight.direction", _camera.Front);
        _lightingShader.SetVector3("spotLight.ambient", 0.0f, 0.0f, 0.0f);
        _lightingShader.SetVector3("spotLight.diffuse", 1.0f, 1.0f, 1.0f);
        _lightingShader.SetVector3("spotLight.specular", 1.0f, 1.0f, 1.0f);
        _lightingShader.SetFloat("spotLight.constant", 1.0f);
        _lightingShader.SetFloat("spotLight.linear", 0.09f);
        _lightingShader.SetFloat("spotLight.quadratic", 0.032f);
        _lightingShader.SetFloat("spotLight.cutOff", MathF.Cos(MathHelper.DegreesToRadians(12.5f)));
        _lightingShader.SetFloat("spotLight.outerCutOff", MathF.Cos(MathHelper.DegreesToRadians(15.0f)));

        _lightingShader.SetMatrix4("projection", projection);
        _lightingShader.SetMatrix4("view", view);
        // Bind diffuse map (unit 0) and specular map (unit 1).
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _diffuseMap);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, _specularMap);

        // Render the 10 containers: rotate first, then translate (row vectors: order of application, left to right).
        GL.BindVertexArray(_cubeVao);
        Vector3 rotationAxis = Vector3.Normalize(new Vector3(1.0f, 0.3f, 0.5f));
        for (int i = 0; i < _cubePositions.Length; i++)
        {
            Matrix4 model = Matrix4.CreateFromAxisAngle(rotationAxis, MathHelper.DegreesToRadians(20.0f * i))
                          * Matrix4.CreateTranslation(_cubePositions[i]);
            _lightingShader.SetMatrix4("model", model);
            GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
        }

        // Also draw the lamp objects: one small cube per point light (scale first, then translate).
        _lightCubeShader.Use();
        _lightCubeShader.SetMatrix4("projection", projection);
        _lightCubeShader.SetMatrix4("view", view);
        GL.BindVertexArray(_lightCubeVao);
        foreach (Vector3 position in _pointLightPositions)
        {
            Matrix4 model = Matrix4.CreateScale(0.2f) * Matrix4.CreateTranslation(position);
            _lightCubeShader.SetMatrix4("model", model);
            GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
        }
    }

    // Sets the uniforms of pointLights[index]; the same default light properties as in the previous chapters.
    private void SetPointLight(int index, Vector3 position)
    {
        string prefix = $"pointLights[{index}]";
        _lightingShader.SetVector3($"{prefix}.position", position);
        _lightingShader.SetVector3($"{prefix}.ambient", 0.05f, 0.05f, 0.05f);
        _lightingShader.SetVector3($"{prefix}.diffuse", 0.8f, 0.8f, 0.8f);
        _lightingShader.SetVector3($"{prefix}.specular", 1.0f, 1.0f, 1.0f);
        _lightingShader.SetFloat($"{prefix}.constant", 1.0f);
        _lightingShader.SetFloat($"{prefix}.linear", 0.09f);
        _lightingShader.SetFloat($"{prefix}.quadratic", 0.032f);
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
        GL.DeleteTexture(_diffuseMap);
        GL.DeleteTexture(_specularMap);
        _lightingShader.Dispose();
        _lightCubeShader.Dispose();
    }
}

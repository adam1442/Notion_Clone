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

namespace LearnOpenGL.PbrLightingLesson;

public partial class MainWindow : Window
{
    private readonly HashSet<Key> _keys = [];
    // The original starts at (0, 0, 3) and expects you to fly backwards; we start far enough away to see the whole 7x7 grid.
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 20.0f));

    private Shader _shader = null!;         // 1.1: albedo / metallic / roughness / ao as uniforms
    private Shader _texturedShader = null!; // 1.2: the same values read from five textures
    private int _sphereVao, _sphereVbo, _sphereEbo, _indexCount;
    private int _albedo, _normal, _metallic, _roughness, _ao;
    private bool _textured;

    private const int NrRows = 7;
    private const int NrColumns = 7;
    private const float Spacing = 2.5f;

    // lights
    private static readonly Vector3[] LightPositions =
    [
        new(-10.0f, 10.0f, 10.0f),
        new(10.0f, 10.0f, 10.0f),
        new(-10.0f, -10.0f, 10.0f),
        new(10.0f, -10.0f, 10.0f),
    ];

    private static readonly Vector3[] LightColors =
    [
        new(300.0f, 300.0f, 300.0f),
        new(300.0f, 300.0f, 300.0f),
        new(300.0f, 300.0f, 300.0f),
        new(300.0f, 300.0f, 300.0f),
    ];

    // The textured demo (1.2) of the original uses ONE light in front of the spheres.
    private static readonly Vector3[] TexturedLightPositions = [new(0.0f, 0.0f, 10.0f), new(0.0f, 0.0f, 10.0f), new(0.0f, 0.0f, 10.0f), new(0.0f, 0.0f, 10.0f)];
    private static readonly Vector3[] TexturedLightColors = [new(150.0f, 150.0f, 150.0f), Vector3.Zero, Vector3.Zero, Vector3.Zero];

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
        if (e.Key == Key.Space && !e.IsRepeat) _textured = !_textured;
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
        _shader = new Shader(S("pbr.vs"), S("pbr.fs"));
        _texturedShader = new Shader(S("pbr.vs"), S("pbr_textured.fs"));

        // Configure global OpenGL state.
        GL.Enable(EnableCap.DepthTest);

        _shader.Use();
        _shader.SetVector3("albedo", 0.5f, 0.0f, 0.0f);
        _shader.SetFloat("ao", 1.0f);

        _texturedShader.Use();
        _texturedShader.SetInt("albedoMap", 0);
        _texturedShader.SetInt("normalMap", 1);
        _texturedShader.SetInt("metallicMap", 2);
        _texturedShader.SetInt("roughnessMap", 3);
        _texturedShader.SetInt("aoMap", 4);

        // Load PBR material textures (rusted iron).
        StbImage.stbi_set_flip_vertically_on_load(1);
        _albedo = LoadTexture("pbr/rusted_iron/albedo.png");
        _normal = LoadTexture("pbr/rusted_iron/normal.png");
        _metallic = LoadTexture("pbr/rusted_iron/metallic.png");
        _roughness = LoadTexture("pbr/rusted_iron/roughness.png");
        _ao = LoadTexture("pbr/rusted_iron/ao.png");

        CreateSphere();
        _initialized = true;
    }

    /// <summary>Builds a UV sphere (position, normal, texcoords) rendered as one long triangle strip, like the original renderSphere().</summary>
    private void CreateSphere()
    {
        const int xSegments = 64;
        const int ySegments = 64;

        var data = new List<float>();
        for (int x = 0; x <= xSegments; x++)
        {
            for (int y = 0; y <= ySegments; y++)
            {
                float xSegment = (float)x / xSegments;
                float ySegment = (float)y / ySegments;
                float xPos = MathF.Cos(xSegment * 2.0f * MathF.PI) * MathF.Sin(ySegment * MathF.PI);
                float yPos = MathF.Cos(ySegment * MathF.PI);
                float zPos = MathF.Sin(xSegment * 2.0f * MathF.PI) * MathF.Sin(ySegment * MathF.PI);

                data.AddRange([xPos, yPos, zPos]);     // position
                data.AddRange([xPos, yPos, zPos]);     // normal (unit sphere: same as the position)
                data.AddRange([xSegment, ySegment]);   // texture coordinates
            }
        }

        var indices = new List<uint>();
        bool oddRow = false;
        for (int y = 0; y < ySegments; y++)
        {
            if (!oddRow) // even rows: y == 0, y == 2; and so on
            {
                for (int x = 0; x <= xSegments; x++)
                {
                    indices.Add((uint)(y * (xSegments + 1) + x));
                    indices.Add((uint)((y + 1) * (xSegments + 1) + x));
                }
            }
            else
            {
                for (int x = xSegments; x >= 0; x--)
                {
                    indices.Add((uint)((y + 1) * (xSegments + 1) + x));
                    indices.Add((uint)(y * (xSegments + 1) + x));
                }
            }
            oddRow = !oddRow;
        }
        _indexCount = indices.Count;

        _sphereVao = GL.GenVertexArray();
        _sphereVbo = GL.GenBuffer();
        _sphereEbo = GL.GenBuffer();
        GL.BindVertexArray(_sphereVao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _sphereVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, data.Count * sizeof(float), data.ToArray(), BufferUsageHint.StaticDraw);
        GL.BindBuffer(BufferTarget.ElementArrayBuffer, _sphereEbo);
        GL.BufferData(BufferTarget.ElementArrayBuffer, indices.Count * sizeof(uint), indices.ToArray(), BufferUsageHint.StaticDraw);
        const int stride = (3 + 3 + 2) * sizeof(float);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, stride, 0);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, stride, 3 * sizeof(float));
        GL.EnableVertexAttribArray(2);
        GL.VertexAttribPointer(2, 2, VertexAttribPointerType.Float, false, stride, 6 * sizeof(float));
        GL.BindVertexArray(0);
    }

    private void RenderSphere()
    {
        GL.BindVertexArray(_sphereVao);
        GL.DrawElements(PrimitiveType.TriangleStrip, _indexCount, DrawElementsType.UnsignedInt, 0);
        GL.BindVertexArray(0);
    }

    /// <summary>glm::transpose(glm::inverse(glm::mat3(model))) with OpenTK row vectors; uploaded with transpose = false.</summary>
    private static void SetNormalMatrix(Shader shader, Matrix4 model)
    {
        Matrix3 normalMatrix = new Matrix3(model).Inverted().Transposed();
        GL.UniformMatrix3(GL.GetUniformLocation(shader.Id, "normalMatrix"), false, ref normalMatrix);
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        if (GlControl.PixelSize != _lastSize)
            _lastSize = GlControl.PixelSize;
        if (_lastSize.X == 0 || _lastSize.Y == 0)
            return;

        if (!_initialized)
            Initialize();

        ProcessInput(delta);

        // GLWpfControl renders into its own framebuffer: we never bind framebuffer 0 here.
        GL.Viewport(0, 0, _lastSize.X, _lastSize.Y);
        GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

        Shader shader = _textured ? _texturedShader : _shader;
        Vector3[] lightPositions = _textured ? TexturedLightPositions : LightPositions;
        Vector3[] lightColors = _textured ? TexturedLightColors : LightColors;

        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), (float)_lastSize.X / _lastSize.Y, 0.1f, 100.0f);
        Matrix4 view = _camera.GetViewMatrix();

        shader.Use();
        shader.SetMatrix4("projection", projection);
        shader.SetMatrix4("view", view);
        shader.SetVector3("camPos", _camera.Position);

        // The original uploads the light uniforms inside the "light spheres" loop (after the first frame's spheres were already drawn);
        // here they are set before drawing anything, so even the first frame is lit.
        for (int i = 0; i < lightPositions.Length; i++)
        {
            shader.SetVector3($"lightPositions[{i}]", lightPositions[i]);
            shader.SetVector3($"lightColors[{i}]", lightColors[i]);
        }

        if (_textured)
        {
            GL.ActiveTexture(TextureUnit.Texture0);
            GL.BindTexture(TextureTarget.Texture2D, _albedo);
            GL.ActiveTexture(TextureUnit.Texture1);
            GL.BindTexture(TextureTarget.Texture2D, _normal);
            GL.ActiveTexture(TextureUnit.Texture2);
            GL.BindTexture(TextureTarget.Texture2D, _metallic);
            GL.ActiveTexture(TextureUnit.Texture3);
            GL.BindTexture(TextureTarget.Texture2D, _roughness);
            GL.ActiveTexture(TextureUnit.Texture4);
            GL.BindTexture(TextureTarget.Texture2D, _ao);
        }

        // render rows*column number of spheres with varying metallic/roughness values scaled by rows and columns respectively
        // (textured demo: all spheres have the same material, defined by the textures)
        for (int row = 0; row < NrRows; row++)
        {
            if (!_textured)
                shader.SetFloat("metallic", (float)row / NrRows);

            for (int col = 0; col < NrColumns; col++)
            {
                // we clamp the roughness to 0.05 - 1.0 as perfectly smooth surfaces (roughness of 0.0) tend to look a bit off on direct lighting.
                if (!_textured)
                    shader.SetFloat("roughness", Math.Clamp((float)col / NrColumns, 0.05f, 1.0f));

                Matrix4 model = Matrix4.CreateTranslation(
                    (col - NrColumns / 2) * Spacing,
                    (row - NrRows / 2) * Spacing,
                    0.0f);
                shader.SetMatrix4("model", model);
                SetNormalMatrix(shader, model);
                RenderSphere();
            }
        }

        // render light source (simply re-render sphere at light positions)
        // this looks a bit off as we use the same shader, but it'll make their positions obvious and keeps the codeprint small.
        // (the textured demo only has one visible light)
        int visibleLights = _textured ? 1 : lightPositions.Length;
        for (int i = 0; i < visibleLights; i++)
        {
            // scale, then translate = order of application with row vectors
            Matrix4 model = Matrix4.CreateScale(0.5f) * Matrix4.CreateTranslation(lightPositions[i]);
            shader.SetMatrix4("model", model);
            SetNormalMatrix(shader, model);
            RenderSphere();
        }
    }

    private static int LoadTexture(string relativePath)
    {
        int texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, texture);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);

        // Always decode to RGBA: it is valid for any image (the albedo/normal PNGs may or may not have an alpha channel).
        using FileStream stream = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "textures", relativePath));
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
        GL.DeleteVertexArray(_sphereVao);
        GL.DeleteBuffer(_sphereVbo);
        GL.DeleteBuffer(_sphereEbo);
        foreach (int texture in new[] { _albedo, _normal, _metallic, _roughness, _ao })
            GL.DeleteTexture(texture);
        _shader.Dispose();
        _texturedShader.Dispose();
    }
}

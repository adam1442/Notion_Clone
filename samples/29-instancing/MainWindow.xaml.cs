using System.IO;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using ContextProfile = OpenTK.Windowing.Common.ContextProfile; // (a plain "using OpenTK.Windowing.Common;" makes MouseButtonEventArgs ambiguous with WPF)
using OpenTK.Wpf;
using StbImageSharp;

namespace LearnOpenGL.InstancingLesson;

public partial class MainWindow : Window
{
    private enum Demo { QuadsUniformArray, QuadsInstancedArray, Asteroids, AsteroidsInstanced }

    private const int QuadCount = 100;
    private const int RockCount = 1000;
    private const int InstancedRockCount = 100000;

    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 3.0f));
    private Shader _quadsUniformShader = null!;   // quads: offsets in a uniform array, indexed with gl_InstanceID
    private Shader _quadsInstancedShader = null!;  // quads: offsets in an instanced array (attribute divisor 1)
    private Shader _modelShader = null!;           // planet and (non-instanced) rocks: one model matrix uniform
    private Shader _asteroidShader = null!;        // instanced rocks: model matrix is a mat4 vertex attribute
    private Model? _planet, _rock;
    private int _quadVao, _quadVbo, _instanceVbo, _matrixVbo;
    private Matrix4[] _rockMatrices = [];          // 1000 matrices (radius 50) for the non-instanced scene
    private Matrix4[] _instancedMatrices = [];     // 100000 matrices (radius 150) for the instanced scene
    private Demo _demo = Demo.QuadsUniformArray;
    private Demo? _appliedDemo;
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

        // The key handler only sets a flag; all GL work happens in Render.
        switch (e.Key)
        {
            case Key.D1: _demo = Demo.QuadsUniformArray; break;
            case Key.D2: _demo = Demo.QuadsInstancedArray; break;
            case Key.D3: _demo = Demo.Asteroids; break;
            case Key.D4: _demo = Demo.AsteroidsInstanced; break;
        }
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

    /// <summary>Generates a large list of semi-random model transformation matrices (the C++ code of the lesson, ported).</summary>
    private static Matrix4[] CreateModelMatrices(int amount, float radius, float offset)
    {
        var modelMatrices = new Matrix4[amount];
        var rng = new Random(Environment.TickCount); // srand(glfwGetTime()): initialize random seed
        // glm::rotate normalizes its axis; OpenTK's CreateFromAxisAngle expects a unit axis, so we normalize it ourselves.
        Vector3 rotationAxis = Vector3.Normalize(new Vector3(0.4f, 0.6f, 0.8f));
        for (int i = 0; i < amount; i++)
        {
            // 1. translation: displace along circle with 'radius' in range [-offset, offset]
            // (as in the original code the "angle" is in degrees, but MathF.Sin/Cos take radians - kept as in the lesson)
            float angle = (float)i / amount * 360.0f;
            float displacement = rng.Next((int)(2 * offset * 100)) / 100.0f - offset;
            float x = MathF.Sin(angle) * radius + displacement;
            displacement = rng.Next((int)(2 * offset * 100)) / 100.0f - offset;
            float y = displacement * 0.4f; // keep height of field smaller compared to width of x and z
            displacement = rng.Next((int)(2 * offset * 100)) / 100.0f - offset;
            float z = MathF.Cos(angle) * radius + displacement;

            // 2. scale: scale between 0.05 and 0.25f
            float scale = rng.Next(20) / 100.0f + 0.05f;

            // 3. rotation: add random rotation around a (semi)randomly picked rotation axis vector
            float rotAngle = rng.Next(360);

            // 4. combine. glm code order: translate, scale, rotate (column vectors: the LAST one is applied first).
            // OpenTK uses row vectors, so the same transform is written in the order it is applied: rotate, scale, translate.
            modelMatrices[i] = Matrix4.CreateFromAxisAngle(rotationAxis, rotAngle)
                               * Matrix4.CreateScale(scale)
                               * Matrix4.CreateTranslation(x, y, z);
        }
        return modelMatrices;
    }

    private void Initialize()
    {
        StbImage.stbi_set_flip_vertically_on_load(1);

        string d = Path.Combine(AppContext.BaseDirectory, "shaders");
        _quadsUniformShader = new Shader(Path.Combine(d, "quads_uniform.vs"), Path.Combine(d, "quads.fs"));
        _quadsInstancedShader = new Shader(Path.Combine(d, "quads_instanced.vs"), Path.Combine(d, "quads.fs"));
        _modelShader = new Shader(Path.Combine(d, "model.vs"), Path.Combine(d, "model.fs"));
        _asteroidShader = new Shader(Path.Combine(d, "asteroids.vs"), Path.Combine(d, "asteroids.fs"));

        // ---- quads -------------------------------------------------------------------------------------------
        // generate a list of 100 quad locations/translation-vectors
        var translations = new Vector2[QuadCount];
        int index = 0;
        float quadOffset = 0.1f;
        for (int y = -10; y < 10; y += 2)
        {
            for (int x = -10; x < 10; x += 2)
            {
                Vector2 translation;
                translation.X = x / 10.0f + quadOffset;
                translation.Y = y / 10.0f + quadOffset;
                translations[index++] = translation;
            }
        }

        // demo 1: the offsets live in a uniform array of the vertex shader
        _quadsUniformShader.Use();
        for (int i = 0; i < QuadCount; i++)
            _quadsUniformShader.SetVector2($"offsets[{i}]", translations[i]);

        // store instance data in an array buffer (demo 2)
        _instanceVbo = GL.GenBuffer();
        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, Vector2.SizeInBytes * QuadCount, translations, BufferUsageHint.StaticDraw);
        GL.BindBuffer(BufferTarget.ArrayBuffer, 0);

        // set up vertex data (and buffer(s)) and configure vertex attributes
        float[] quadVertices =
        [
            // positions     // colors
            -0.05f,  0.05f,  1.0f, 0.0f, 0.0f,
             0.05f, -0.05f,  0.0f, 1.0f, 0.0f,
            -0.05f, -0.05f,  0.0f, 0.0f, 1.0f,

            -0.05f,  0.05f,  1.0f, 0.0f, 0.0f,
             0.05f, -0.05f,  0.0f, 1.0f, 0.0f,
             0.05f,  0.05f,  0.0f, 1.0f, 1.0f
        ];
        _quadVao = GL.GenVertexArray();
        _quadVbo = GL.GenBuffer();
        GL.BindVertexArray(_quadVao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _quadVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, quadVertices.Length * sizeof(float), quadVertices, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 2, VertexAttribPointerType.Float, false, 5 * sizeof(float), 0);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, 5 * sizeof(float), 2 * sizeof(float));
        // also set instance data: attribute 2 is the instanced array (the uniform-array shader of demo 1 simply ignores it)
        GL.EnableVertexAttribArray(2);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        GL.VertexAttribPointer(2, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), 0);
        GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
        GL.VertexAttribDivisor(2, 1); // tell OpenGL this is an instanced vertex attribute.
        GL.BindVertexArray(0);

        GL.Enable(EnableCap.DepthTest);
        _initialized = true;

        // ---- asteroids ---------------------------------------------------------------------------------------
        string models = Path.Combine(AppContext.BaseDirectory, "models");
        string rockPath = Path.Combine(models, "rock", "rock.obj");
        string planetPath = Path.Combine(models, "planet", "planet.obj");
        if (!File.Exists(rockPath) || !File.Exists(planetPath))
        {
            MessageBox.Show($"Model not found:\n{rockPath}\n{planetPath}\n\nDemos 3 and 4 need the models: download planet.zip and rock.zip from learnopengl.com/data/models/ and extract them to samples/resources/models/planet/ and samples/resources/models/rock/, then rebuild.",
                "Instancing", MessageBoxButton.OK, MessageBoxImage.Warning);
            return;
        }
        _rock = new Model(rockPath);
        _planet = new Model(planetPath);

        // generate a large list of semi-random model transformation matrices
        _rockMatrices = CreateModelMatrices(RockCount, radius: 50.0f, offset: 2.5f);
        _instancedMatrices = CreateModelMatrices(InstancedRockCount, radius: 150.0f, offset: 25.0f);

        // vertex buffer object
        _matrixVbo = GL.GenBuffer();
        GL.BindBuffer(BufferTarget.ArrayBuffer, _matrixVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, InstancedRockCount * Unsafe.SizeOf<Matrix4>(), _instancedMatrices, BufferUsageHint.StaticDraw);

        // set transformation matrices as an instance vertex attribute (with divisor 1).
        // Note: we take the (now public) VAO of every rock mesh and add new attribute pointers to it.
        foreach (Mesh mesh in _rock.Meshes)
        {
            GL.BindVertexArray(mesh.Vao);
            // vertex attributes: a mat4 occupies 4 consecutive attribute locations (3, 4, 5, 6), one vec4 each
            int vec4Size = Unsafe.SizeOf<Vector4>();
            GL.EnableVertexAttribArray(3);
            GL.VertexAttribPointer(3, 4, VertexAttribPointerType.Float, false, 4 * vec4Size, 0);
            GL.EnableVertexAttribArray(4);
            GL.VertexAttribPointer(4, 4, VertexAttribPointerType.Float, false, 4 * vec4Size, 1 * vec4Size);
            GL.EnableVertexAttribArray(5);
            GL.VertexAttribPointer(5, 4, VertexAttribPointerType.Float, false, 4 * vec4Size, 2 * vec4Size);
            GL.EnableVertexAttribArray(6);
            GL.VertexAttribPointer(6, 4, VertexAttribPointerType.Float, false, 4 * vec4Size, 3 * vec4Size);

            GL.VertexAttribDivisor(3, 1);
            GL.VertexAttribDivisor(4, 1);
            GL.VertexAttribDivisor(5, 1);
            GL.VertexAttribDivisor(6, 1);

            GL.BindVertexArray(0);
        }
        GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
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

        // Put the camera where the lesson's samples have it: 55 for the 1000-rock ring, 155 for the 100000-rock ring.
        if (_appliedDemo != _demo)
        {
            _appliedDemo = _demo;
            if (_demo == Demo.Asteroids) _camera.Position = new Vector3(0.0f, 0.0f, 55.0f);
            else if (_demo == Demo.AsteroidsInstanced) _camera.Position = new Vector3(0.0f, 0.0f, 155.0f);
        }

        GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

        switch (_demo)
        {
            case Demo.QuadsUniformArray:
                // draw 100 instanced quads: one draw call
                _quadsUniformShader.Use();
                GL.BindVertexArray(_quadVao);
                GL.DrawArraysInstanced(PrimitiveType.Triangles, 0, 6, QuadCount); // 100 triangles of 6 vertices each
                GL.BindVertexArray(0);
                break;

            case Demo.QuadsInstancedArray:
                _quadsInstancedShader.Use();
                GL.BindVertexArray(_quadVao);
                GL.DrawArraysInstanced(PrimitiveType.Triangles, 0, 6, QuadCount);
                GL.BindVertexArray(0);
                break;

            case Demo.Asteroids when _planet is not null && _rock is not null:
                DrawPlanet();
                // draw meteorites: 1000 draw calls (one per rock; each call also re-binds the textures)
                _modelShader.Use();
                for (int i = 0; i < _rockMatrices.Length; i++)
                {
                    _modelShader.SetMatrix4("model", _rockMatrices[i]);
                    _rock.Draw(_modelShader);
                }
                break;

            case Demo.AsteroidsInstanced when _planet is not null && _rock is not null:
                DrawPlanet();
                // draw meteorites: one glDrawElementsInstanced call per mesh of the rock model
                float aspect = _lastSize.Y == 0 ? 1.0f : (float)_lastSize.X / _lastSize.Y;
                _asteroidShader.Use();
                _asteroidShader.SetMatrix4("projection", Matrix4.CreatePerspectiveFieldOfView(MathHelper.DegreesToRadians(45.0f), aspect, 0.1f, 1000.0f));
                _asteroidShader.SetMatrix4("view", _camera.GetViewMatrix());
                _asteroidShader.SetInt("texture_diffuse1", 0);
                GL.ActiveTexture(TextureUnit.Texture0);
                GL.BindTexture(TextureTarget.Texture2D, _rock.TexturesLoaded[0].Id); // textures_loaded is public in this lesson
                foreach (Mesh mesh in _rock.Meshes)
                {
                    GL.BindVertexArray(mesh.Vao);
                    GL.DrawElementsInstanced(PrimitiveType.Triangles, mesh.Indices.Length, DrawElementsType.UnsignedInt, IntPtr.Zero, InstancedRockCount);
                    GL.BindVertexArray(0);
                }
                break;
        }
    }

    private void DrawPlanet()
    {
        // configure transformation matrices
        float aspect = _lastSize.Y == 0 ? 1.0f : (float)_lastSize.X / _lastSize.Y;
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(MathHelper.DegreesToRadians(45.0f), aspect, 0.1f, 1000.0f);
        Matrix4 view = _camera.GetViewMatrix();
        _modelShader.Use();
        _modelShader.SetMatrix4("projection", projection);
        _modelShader.SetMatrix4("view", view);

        // draw planet (row vectors: scale first, then translate)
        Matrix4 model = Matrix4.CreateScale(4.0f, 4.0f, 4.0f) * Matrix4.CreateTranslation(0.0f, -3.0f, 0.0f);
        _modelShader.SetMatrix4("model", model);
        _planet!.Draw(_modelShader);
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        StopMouseCapture();
        if (!_initialized)
            return;

        GlControl.Context?.MakeCurrent();
        _rock?.Dispose();
        _planet?.Dispose();
        GL.DeleteVertexArray(_quadVao);
        GL.DeleteBuffer(_quadVbo);
        GL.DeleteBuffer(_instanceVbo);
        GL.DeleteBuffer(_matrixVbo);
        _quadsUniformShader.Dispose();
        _quadsInstancedShader.Dispose();
        _modelShader.Dispose();
        _asteroidShader.Dispose();
    }
}

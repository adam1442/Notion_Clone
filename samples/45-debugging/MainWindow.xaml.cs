using System.IO;
using System.Windows;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using ContextFlags = OpenTK.Windowing.Common.ContextFlags; // (a plain "using OpenTK.Windowing.Common;" can make WPF types ambiguous)
using ContextProfile = OpenTK.Windowing.Common.ContextProfile;
using OpenTK.Wpf;
using StbImageSharp;

namespace LearnOpenGL.DebuggingLesson;

public partial class MainWindow : Window
{
    private const int ScrWidth = 800;
    private const int ScrHeight = 600;

    private Shader _shader = null!;
    private int _cubeVao, _cubeVbo, _texture;
    private double _time;
    private bool _initialized;

    // positions + texture coords of the cube (5 floats per vertex), as in the original sample
    private static readonly float[] Vertices =
    [
    // back face
    -0.5f, -0.5f, -0.5f,  0.0f,  0.0f, // bottom-left
    0.5f,  0.5f, -0.5f,  1.0f,  1.0f, // top-right
    0.5f, -0.5f, -0.5f,  1.0f,  0.0f, // bottom-right
    0.5f,  0.5f, -0.5f,  1.0f,  1.0f, // top-right
    -0.5f, -0.5f, -0.5f,  0.0f,  0.0f, // bottom-left
    -0.5f,  0.5f, -0.5f,  0.0f,  1.0f, // top-left
    // front face
    -0.5f, -0.5f,  0.5f,  0.0f,  0.0f, // bottom-left
    0.5f, -0.5f,  0.5f,  1.0f,  0.0f, // bottom-right
    0.5f,  0.5f,  0.5f,  1.0f,  1.0f, // top-right
    0.5f,  0.5f,  0.5f,  1.0f,  1.0f, // top-right
    -0.5f,  0.5f,  0.5f,  0.0f,  1.0f, // top-left
    -0.5f, -0.5f,  0.5f,  0.0f,  0.0f, // bottom-left
    // left face
    -0.5f,  0.5f,  0.5f, -1.0f,  0.0f, // top-right
    -0.5f,  0.5f, -0.5f, -1.0f,  1.0f, // top-left
    -0.5f, -0.5f, -0.5f, -0.0f,  1.0f, // bottom-left
    -0.5f, -0.5f, -0.5f, -0.0f,  1.0f, // bottom-left
    -0.5f, -0.5f,  0.5f, -0.0f,  0.0f, // bottom-right
    -0.5f,  0.5f,  0.5f, -1.0f,  0.0f, // top-right
    // right face
    0.5f,  0.5f,  0.5f,  1.0f,  0.0f, // top-left
    0.5f, -0.5f, -0.5f,  0.0f,  1.0f, // bottom-right
    0.5f,  0.5f, -0.5f,  1.0f,  1.0f, // top-right
    0.5f, -0.5f, -0.5f,  0.0f,  1.0f, // bottom-right
    0.5f,  0.5f,  0.5f,  1.0f,  0.0f, // top-left
    0.5f, -0.5f,  0.5f,  0.0f,  0.0f, // bottom-left
    // bottom face
    -0.5f, -0.5f, -0.5f,  0.0f,  1.0f, // top-right
    0.5f, -0.5f, -0.5f,  1.0f,  1.0f, // top-left
    0.5f, -0.5f,  0.5f,  1.0f,  0.0f, // bottom-left
    0.5f, -0.5f,  0.5f,  1.0f,  0.0f, // bottom-left
    -0.5f, -0.5f,  0.5f,  0.0f,  0.0f, // bottom-right
    -0.5f, -0.5f, -0.5f,  0.0f,  1.0f, // top-right
    // top face
    -0.5f,  0.5f, -0.5f,  0.0f,  1.0f, // top-left
    0.5f,  0.5f,  0.5f,  1.0f,  0.0f, // bottom-right
    0.5f,  0.5f, -0.5f,  1.0f,  1.0f, // top-right
    0.5f,  0.5f,  0.5f,  1.0f,  0.0f, // bottom-right
    -0.5f,  0.5f, -0.5f,  0.0f,  1.0f, // top-left
    -0.5f,  0.5f,  0.5f,  0.0f,  0.0f  // bottom-left
    ];

    public MainWindow()
    {
        InitializeComponent();
        GlControl.Start(new GLWpfControlSettings
        {
            MajorVersion = 4,                  // debug output is core since OpenGL 4.3
            MinorVersion = 3,
            Profile = ContextProfile.Core,
            ContextFlags = ContextFlags.Debug, // comment this line in a release build!
        });
        GlDebug.Output += line => { LogBox.AppendText(line + Environment.NewLine); LogBox.ScrollToEnd(); };
    }

    private void Initialize()
    {
        // enable OpenGL debug context if context allows for debug context
        GlDebug.Enable();

        // configure global opengl state
        GL.Enable(EnableCap.DepthTest);
        GL.Enable(EnableCap.CullFace);

        // OpenGL initial state
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        _shader = new Shader(Path.Combine(shaderDir, "debugging.vs"), Path.Combine(shaderDir, "debugging.fs"));

        // configure 3D cube
        _cubeVao = GL.GenVertexArray();
        _cubeVbo = GL.GenBuffer();
        // fill buffer
        GL.BindBuffer(BufferTarget.ArrayBuffer, _cubeVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, Vertices.Length * sizeof(float), Vertices, BufferUsageHint.StaticDraw);
        // link vertex attributes
        GL.BindVertexArray(_cubeVao);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 5 * sizeof(float), 0);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 2, VertexAttribPointerType.Float, false, 5 * sizeof(float), 3 * sizeof(float));
        GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
        GL.BindVertexArray(0);

        // load cube texture
        _texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, _texture);
        StbImage.stbi_set_flip_vertically_on_load(1);
        using (FileStream stream = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "textures", "wood.png")))
        {
            ImageResult image = ImageResult.FromStream(stream, ColorComponents.RedGreenBlue);
            GL.TexImage2D((TextureTarget)0x8D40 /* GL_FRAMEBUFFER, as written in the original sample */, 0, PixelInternalFormat.Rgb,
                image.Width, image.Height, 0, PixelFormat.Rgb, PixelType.UnsignedByte, image.Data);
            GL.GenerateMipmap(GenerateMipmapTarget.Texture2D);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
        }

        // set up projection matrix
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(MathHelper.DegreesToRadians(45.0f), (float)ScrWidth / ScrHeight, 0.1f, 10.0f);
        _shader.SetMatrix4("projection", projection);
        _shader.SetInt("tex", 0);

        // the lesson's glCheckError() call: it prints the error flags that are set at this point (with file and line)
        GlDebug.CheckError();
        _initialized = true;
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        Vector2i size = GlControl.PixelSize;
        if (size.X == 0 || size.Y == 0)
            return;

        if (!_initialized)
            Initialize();

        _time += delta.TotalSeconds;

        // render
        GL.Viewport(0, 0, size.X, size.Y);
        GL.ClearColor(0.0f, 0.0f, 0.0f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

        _shader.Use();
        const float rotationSpeed = 10.0f;
        float angle = (float)_time * rotationSpeed;
        // GLM applies the rotation first and then the translation; with OpenTK row vectors the order is written the other way round
        Matrix4 model = Matrix4.CreateFromAxisAngle(Vector3.Normalize(new Vector3(1.0f, 1.0f, 1.0f)), MathHelper.DegreesToRadians(angle))
                      * Matrix4.CreateTranslation(0.0f, 0.0f, -2.5f);
        _shader.SetMatrix4("model", model);

        GL.BindTexture(TextureTarget.Texture2D, _texture);
        GL.BindVertexArray(_cubeVao);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 36);
        GL.BindVertexArray(0);
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (!_initialized)
            return;
        GlControl.Context?.MakeCurrent();
        GL.DeleteVertexArray(_cubeVao);
        GL.DeleteBuffer(_cubeVbo);
        GL.DeleteTexture(_texture);
        _shader.Dispose();
    }
}

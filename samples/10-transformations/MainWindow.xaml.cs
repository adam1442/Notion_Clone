using System.Diagnostics;
using System.IO;
using System.Windows;
using System.Windows.Input;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using OpenTK.Windowing.Common;
using OpenTK.Wpf;
using StbImageSharp;

namespace LearnOpenGL.Transformations;

public partial class MainWindow : Window
{
    private readonly float[] _vertices =
    [
        // positions          // texture coords
         0.5f,  0.5f, 0.0f,   1.0f, 1.0f,   // top right
         0.5f, -0.5f, 0.0f,   1.0f, 0.0f,   // bottom right
        -0.5f, -0.5f, 0.0f,   0.0f, 0.0f,   // bottom left
        -0.5f,  0.5f, 0.0f,   0.0f, 1.0f,   // top left
    ];

    private readonly uint[] _indices =
    [
        0, 1, 3, // first triangle
        1, 2, 3, // second triangle
    ];

    private int _vao, _vbo, _ebo, _texture1, _texture2;
    private Shader _ourShader = null!;
    private readonly Stopwatch _clock = Stopwatch.StartNew();
    private bool _initialized;
    private Vector2i _lastSize;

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
            Close();
    }

    private void Initialize()
    {
        // build and compile our shader program (files are copied next to the .exe by the .csproj)
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        _ourShader = new Shader(Path.Combine(shaderDir, "shader.vs"), Path.Combine(shaderDir, "shader.fs"));

        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        _ebo = GL.GenBuffer();

        GL.BindVertexArray(_vao);

        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, _vertices.Length * sizeof(float), _vertices, BufferUsageHint.StaticDraw);

        GL.BindBuffer(BufferTarget.ElementArrayBuffer, _ebo);
        GL.BufferData(BufferTarget.ElementArrayBuffer, _indices.Length * sizeof(uint), _indices, BufferUsageHint.StaticDraw);

        // position attribute
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 5 * sizeof(float), 0);
        GL.EnableVertexAttribArray(0);
        // texture coord attribute
        GL.VertexAttribPointer(1, 2, VertexAttribPointerType.Float, false, 5 * sizeof(float), 3 * sizeof(float));
        GL.EnableVertexAttribArray(1);

        // tell stb_image to flip loaded textures on the y-axis (OpenGL's 0.0 is the bottom, images have it on top)
        StbImage.stbi_set_flip_vertically_on_load(1);

        // texture 1: the wooden container (RGB, jpg)
        _texture1 = LoadTexture("container.jpg", ColorComponents.RedGreenBlue, PixelFormat.Rgb);
        // texture 2: awesomeface.png has an alpha channel, so we load it as RGBA
        _texture2 = LoadTexture("awesomeface.png", ColorComponents.RedGreenBlueAlpha, PixelFormat.Rgba);

        // tell OpenGL for each sampler to which texture unit it belongs to (only has to be done once)
        _ourShader.Use(); // don't forget to activate/use the shader before setting uniforms!
        GL.Uniform1(GL.GetUniformLocation(_ourShader.Id, "texture1"), 0); // set it manually
        _ourShader.SetInt("texture2", 1); // or with the shader class

        // the lesson's first experiment: translate the vector (1,0,0) by (1,1,0)
        // OpenTK uses row vectors, so the vector goes on the LEFT of the matrix: v * M
        Vector4 vec = new(1.0f, 0.0f, 0.0f, 1.0f);
        Matrix4 trans = Matrix4.CreateTranslation(1.0f, 1.0f, 0.0f);
        vec = vec * trans;
        Debug.WriteLine($"{vec.X}{vec.Y}{vec.Z}"); // 210

        _initialized = true;
    }

    private static int LoadTexture(string fileName, ColorComponents components, PixelFormat format)
    {
        int texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, texture);
        // set the texture wrapping parameters
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);
        // set texture filtering parameters
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.LinearMipmapLinear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);

        // load image, create texture and generate mipmaps
        using FileStream stream = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "textures", fileName));
        ImageResult image = ImageResult.FromStream(stream, components);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgb, image.Width, image.Height, 0,
            format, PixelType.UnsignedByte, image.Data);
        GL.GenerateMipmap(GenerateMipmapTarget.Texture2D);
        return texture;
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        if (!_initialized)
            Initialize();

        if (GlControl.PixelSize != _lastSize)
        {
            _lastSize = GlControl.PixelSize;
            GL.Viewport(0, 0, _lastSize.X, _lastSize.Y);
        }

        // render
        GL.ClearColor(0.2f, 0.3f, 0.3f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit);

        // bind textures on corresponding texture units
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _texture1);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, _texture2);

        // create transformations: rotate first, then translate to the bottom-right corner.
        // Row-vector convention: the matrices are multiplied in the order they are APPLIED (left to right),
        // the opposite of GLM's  translate(...) then rotate(...)  call order.
        Matrix4 trans = Matrix4.CreateRotationZ((float)_clock.Elapsed.TotalSeconds)
                      * Matrix4.CreateTranslation(0.5f, -0.5f, 0.0f);

        // get matrix's uniform location and set matrix (transpose = false, see Shader.SetMatrix4)
        _ourShader.Use();
        _ourShader.SetMatrix4("transform", trans);

        // render container
        GL.BindVertexArray(_vao);
        GL.DrawElements(PrimitiveType.Triangles, 6, DrawElementsType.UnsignedInt, 0);
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (!_initialized)
            return;

        GlControl.Context?.MakeCurrent();
        GL.DeleteVertexArray(_vao);
        GL.DeleteBuffer(_vbo);
        GL.DeleteBuffer(_ebo);
        GL.DeleteTexture(_texture1);
        GL.DeleteTexture(_texture2);
        _ourShader.Dispose();
    }
}

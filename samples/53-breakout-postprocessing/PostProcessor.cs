using System.Diagnostics;
using OpenTK.Graphics.OpenGL4;
using LearnOpenGL.Shared;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

/// <summary>
/// PostProcessor hosts all PostProcessing effects for the Breakout Game.
/// It renders the game on a textured quad after which one can enable specific effects by enabling either the Confuse, Chaos or Shake boolean.
/// It is required to call BeginRender() before rendering the game and EndRender() after rendering the game for the class to work.
/// </summary>
public sealed class PostProcessor : IDisposable
{
    // state
    public Shader PostProcessingShader { get; }
    public Texture2D Texture { get; }
    public int Width { get; }
    public int Height { get; }
    // options
    public bool Confuse { get; set; }
    public bool Chaos { get; set; }
    public bool Shake { get; set; }
    /// <summary>The framebuffer that EndRender returns to. With GLWpfControl this is GlControl.Framebuffer, NOT 0.</summary>
    public int ScreenFramebuffer { get; set; }

    // render state
    private readonly int _msfbo; // MSFBO = Multisampled FBO. FBO is regular, used for blitting MS color-buffer to texture
    private readonly int _fbo;
    private readonly int _rbo;  // RBO is used for multisampled color buffer
    private int _vao;
    private int _vbo;

    /// <summary>Constructor.</summary>
    public PostProcessor(Shader shader, int width, int height)
    {
        PostProcessingShader = shader;
        // (RGB8 for both the renderbuffer and the texture: the blit of a multisampled buffer wants identical formats)
        Texture = new Texture2D { InternalFormat = PixelInternalFormat.Rgb8 };
        Width = width;
        Height = height;

        // initialize renderbuffer/framebuffer object
        _msfbo = GL.GenFramebuffer();
        _fbo = GL.GenFramebuffer();
        _rbo = GL.GenRenderbuffer();

        // initialize renderbuffer storage with a multisampled color buffer (don't need a depth/stencil buffer)
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _msfbo);
        GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, _rbo);
        GL.RenderbufferStorageMultisample(RenderbufferTarget.Renderbuffer, 4, RenderbufferStorage.Rgb8, width, height); // allocate storage for render buffer object
        GL.FramebufferRenderbuffer(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, RenderbufferTarget.Renderbuffer, _rbo); // attach MS render buffer object to framebuffer
        if (GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer) != FramebufferErrorCode.FramebufferComplete)
            Debug.WriteLine("ERROR::POSTPROCESSOR: Failed to initialize MSFBO");

        // also initialize the FBO/texture to blit multisampled color-buffer to; used for shader operations (for postprocessing effects)
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _fbo);
        Texture.Generate(width, height, null);
        GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, Texture.Id, 0); // attach texture to framebuffer as its color attachment
        if (GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer) != FramebufferErrorCode.FramebufferComplete)
            Debug.WriteLine("ERROR::POSTPROCESSOR: Failed to initialize FBO");
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, 0); // (the caller binds the real screen framebuffer again; see EndRender)

        // initialize render data and uniforms
        InitRenderData();
        PostProcessingShader.Use();
        PostProcessingShader.SetInt("scene", 0);
        float offset = 1.0f / 300.0f;
        float[] offsets =
        [
            -offset,  offset,  // top-left
             0.0f,    offset,  // top-center
             offset,  offset,  // top-right
            -offset,  0.0f,    // center-left
             0.0f,    0.0f,    // center-center
             offset,  0.0f,    // center - right
            -offset, -offset,  // bottom-left
             0.0f,   -offset,  // bottom-center
             offset, -offset,  // bottom-right
        ];
        GL.Uniform2(GL.GetUniformLocation(PostProcessingShader.Id, "offsets"), 9, offsets);
        int[] edgeKernel =
        [
            -1, -1, -1,
            -1,  8, -1,
            -1, -1, -1,
        ];
        GL.Uniform1(GL.GetUniformLocation(PostProcessingShader.Id, "edge_kernel"), 9, edgeKernel);
        float[] blurKernel =
        [
            1.0f / 16.0f, 2.0f / 16.0f, 1.0f / 16.0f,
            2.0f / 16.0f, 4.0f / 16.0f, 2.0f / 16.0f,
            1.0f / 16.0f, 2.0f / 16.0f, 1.0f / 16.0f,
        ];
        GL.Uniform1(GL.GetUniformLocation(PostProcessingShader.Id, "blur_kernel"), 9, blurKernel);
    }

    /// <summary>Prepares the postprocessor's framebuffer operations before rendering the game.</summary>
    public void BeginRender()
    {
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _msfbo);
        GL.ClearColor(0.0f, 0.0f, 0.0f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit);
    }

    /// <summary>Should be called after rendering the game, so it stores all the rendered data into a texture object.</summary>
    public void EndRender()
    {
        // now resolve multisampled color-buffer into intermediate FBO to store to texture
        GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, _msfbo);
        GL.BindFramebuffer(FramebufferTarget.DrawFramebuffer, _fbo);
        GL.BlitFramebuffer(0, 0, Width, Height, 0, 0, Width, Height, ClearBufferMask.ColorBufferBit, BlitFramebufferFilter.Nearest);
        // binds both READ and WRITE framebuffer to the screen framebuffer (GLWpfControl's own FBO instead of the default framebuffer 0)
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, ScreenFramebuffer);
    }

    /// <summary>Renders the PostProcessor texture quad (as a screen-encompassing large sprite).</summary>
    public void Render(float time)
    {
        // set uniforms/options
        PostProcessingShader.Use();
        PostProcessingShader.SetFloat("time", time);
        PostProcessingShader.SetBool("confuse", Confuse);
        PostProcessingShader.SetBool("chaos", Chaos);
        PostProcessingShader.SetBool("shake", Shake);
        // render textured quad
        GL.ActiveTexture(TextureUnit.Texture0);
        Texture.Bind();
        GL.BindVertexArray(_vao);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
        GL.BindVertexArray(0);
    }

    // initialize quad for rendering postprocessing texture
    private void InitRenderData()
    {
        // configure VAO/VBO
        float[] vertices =
        [
            // pos        // tex
            -1.0f, -1.0f, 0.0f, 0.0f,
             1.0f,  1.0f, 1.0f, 1.0f,
            -1.0f,  1.0f, 0.0f, 1.0f,

            -1.0f, -1.0f, 0.0f, 0.0f,
             1.0f, -1.0f, 1.0f, 0.0f,
             1.0f,  1.0f, 1.0f, 1.0f,
        ];
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();

        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, vertices.Length * sizeof(float), vertices, BufferUsageHint.StaticDraw);

        GL.BindVertexArray(_vao);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 4, VertexAttribPointerType.Float, false, 4 * sizeof(float), 0);
        GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
        GL.BindVertexArray(0);
    }

    public void Dispose()
    {
        GL.DeleteFramebuffer(_msfbo);
        GL.DeleteFramebuffer(_fbo);
        GL.DeleteRenderbuffer(_rbo);
        GL.DeleteVertexArray(_vao);
        GL.DeleteBuffer(_vbo);
        Texture.Dispose();
    }
}

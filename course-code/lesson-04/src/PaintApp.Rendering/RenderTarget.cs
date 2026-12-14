using OpenTK.Graphics.OpenGL4;

namespace PaintApp.Rendering;

/// <summary>An RGBA8 texture that can also be drawn into (texture + framebuffer object).</summary>
public sealed class RenderTarget : IDisposable
{
    public int Texture { get; }
    public int Framebuffer { get; }
    public int Width { get; }
    public int Height { get; }

    public RenderTarget(int width, int height)
    {
        Width = width;
        Height = height;

        Texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, Texture);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgba8, width, height, 0,
            PixelFormat.Rgba, PixelType.UnsignedByte, IntPtr.Zero);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);

        Framebuffer = GL.GenFramebuffer();
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, Framebuffer);
        GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0,
            TextureTarget.Texture2D, Texture, 0);

        var status = GL.CheckFramebufferStatus(FramebufferTarget.Framebuffer);
        if (status != FramebufferErrorCode.FramebufferComplete)
            throw new InvalidOperationException($"Framebuffer is not complete: {status}");
    }

    /// <summary>Makes this target the current draw target and sets the viewport to cover it.</summary>
    public void Bind()
    {
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, Framebuffer);
        GL.Viewport(0, 0, Width, Height);
    }

    public void Clear(float r, float g, float b, float a)
    {
        Bind();
        GL.ClearColor(r, g, b, a);
        GL.Clear(ClearBufferMask.ColorBufferBit);
    }

    public void Dispose()
    {
        GL.DeleteFramebuffer(Framebuffer);
        GL.DeleteTexture(Texture);
    }
}

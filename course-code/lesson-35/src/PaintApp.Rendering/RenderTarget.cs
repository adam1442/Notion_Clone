using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Geometry;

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

    /// <summary>
    /// Copies <paramref name="rect"/> (top-left origin) into the same place of <paramref name="destination"/> (same size). Needed because a shader may not
    /// read the texture it is drawing into; blend modes read this copy as "the backdrop". The scissor box would also clip the blit, so it is switched off briefly.
    /// When it returns, THIS target is the bound framebuffer. NOT RUN on a GPU yet.
    /// </summary>
    public void CopyTo(RenderTarget destination, PixelRect rect)
    {
        bool scissor = GL.IsEnabled(EnableCap.ScissorTest);
        if (scissor) GL.Disable(EnableCap.ScissorTest);

        int y0 = Height - (rect.Y + rect.Height);   // GL's origin is bottom-left
        GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, Framebuffer);
        GL.BindFramebuffer(FramebufferTarget.DrawFramebuffer, destination.Framebuffer);
        GL.BlitFramebuffer(rect.X, y0, rect.X + rect.Width, y0 + rect.Height,
            rect.X, y0, rect.X + rect.Width, y0 + rect.Height, ClearBufferMask.ColorBufferBit, BlitFramebufferFilter.Nearest);
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, Framebuffer);

        if (scissor) GL.Enable(EnableCap.ScissorTest);
    }

    public void Dispose()
    {
        GL.DeleteFramebuffer(Framebuffer);
        GL.DeleteTexture(Texture);
    }
}

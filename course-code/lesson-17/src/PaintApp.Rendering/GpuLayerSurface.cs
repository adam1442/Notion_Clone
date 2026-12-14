using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Rendering;

/// <summary>
/// The pixels of one layer as a GL texture. Rows are in glReadPixels order (bottom first) for BOTH ReadPixels and WritePixels,
/// which is exactly what <c>PixelPatchCommand</c> needs. All methods need a current GL context. NOT RUN on a GPU yet.
/// </summary>
public sealed class GpuLayerSurface : ILayerSurface, IDisposable
{
    public GpuLayerSurface(int width, int height)
    {
        Target = new RenderTarget(width, height);
        Target.Clear(0f, 0f, 0f, 0f);
    }

    public RenderTarget Target { get; }

    public int Width => Target.Width;

    public int Height => Target.Height;

    // glReadPixels / glTexSubImage2D use a bottom-left origin; our rects are top-left.
    private int GlY(PixelRect rect) => Target.Height - (rect.Y + rect.Height);

    public byte[] ReadPixels(PixelRect rect)
    {
        var data = new byte[rect.Width * rect.Height * 4];
        GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, Target.Framebuffer);
        GL.PixelStore(PixelStoreParameter.PackAlignment, 1);
        GL.ReadPixels(rect.X, GlY(rect), rect.Width, rect.Height, PixelFormat.Rgba, PixelType.UnsignedByte, data);
        return data;
    }

    public void WritePixels(PixelRect rect, byte[] rgba)
    {
        GL.BindTexture(TextureTarget.Texture2D, Target.Texture);
        GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1);
        GL.TexSubImage2D(TextureTarget.Texture2D, 0, rect.X, GlY(rect), rect.Width, rect.Height,
            PixelFormat.Rgba, PixelType.UnsignedByte, rgba);
    }

    public void Dispose() => Target.Dispose();
}

public sealed class GpuLayerSurfaceFactory : ILayerSurfaceFactory
{
    public ILayerSurface Create(int width, int height) => new GpuLayerSurface(width, height);
}

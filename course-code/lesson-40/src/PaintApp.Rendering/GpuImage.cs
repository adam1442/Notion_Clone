using OpenTK.Graphics.OpenGL4;

namespace PaintApp.Rendering;

/// <summary>
/// Moves RGBA8 between CPU arrays (row 0 = TOP, like everything in Core) and a <see cref="RenderTarget"/> (GL stores row 0 = BOTTOM) (lesson 38).
/// The flip lives in exactly one place so that no pass has to remember it.
/// </summary>
public static class GpuImage
{
    public static byte[] FlipRows(ReadOnlySpan<byte> rgba, int width, int height)
    {
        int stride = width * 4;
        var flipped = new byte[rgba.Length];
        for (int row = 0; row < height; row++)
            rgba.Slice(row * stride, stride).CopyTo(flipped.AsSpan((height - 1 - row) * stride, stride));
        return flipped;
    }

    /// <summary>Overwrites the whole target (no blending). <paramref name="topFirst"/> is width×height×4 bytes.</summary>
    public static void Upload(RenderTarget target, ReadOnlySpan<byte> topFirst) => UploadRect(target, 0, 0, target.Width, target.Height, topFirst);

    /// <summary>Overwrites a rectangle given in top-left coordinates.</summary>
    public static void UploadRect(RenderTarget target, int x, int y, int width, int height, ReadOnlySpan<byte> topFirst)
    {
        byte[] bottomFirst = FlipRows(topFirst, width, height);
        GL.BindTexture(TextureTarget.Texture2D, target.Texture);
        GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1);
        GL.TexSubImage2D(TextureTarget.Texture2D, 0, x, target.Height - (y + height), width, height, PixelFormat.Rgba, PixelType.UnsignedByte, bottomFirst);
    }

    /// <summary>Synchronous read (this stalls until the GPU is done: the very thing <c>PboReadbackRing</c> avoids).</summary>
    public static byte[] Read(RenderTarget target) => ReadRect(target, 0, 0, target.Width, target.Height);

    public static byte[] ReadRect(RenderTarget target, int x, int y, int width, int height)
    {
        var data = new byte[width * height * 4];
        GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, target.Framebuffer);
        GL.PixelStore(PixelStoreParameter.PackAlignment, 1);
        GL.ReadPixels(x, target.Height - (y + height), width, height, PixelFormat.Rgba, PixelType.UnsignedByte, data);
        return FlipRows(data, width, height);
    }
}

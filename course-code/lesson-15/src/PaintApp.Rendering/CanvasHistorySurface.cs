using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;

namespace PaintApp.Rendering;

/// <summary>
/// Keeps a "shadow" copy of the canvas (state after the last committed step) so a finished stroke
/// can be turned into a before/after pixel patch. All methods need a current GL context.
/// </summary>
public sealed class CanvasHistorySurface : IPixelSurface, IDisposable
{
    private readonly RenderTarget _canvas;
    private readonly RenderTarget _shadow;

    public CanvasHistorySurface(RenderTarget canvas)
    {
        _canvas = canvas;
        _shadow = new RenderTarget(canvas.Width, canvas.Height);
        _shadow.Clear(0f, 0f, 0f, 0f); // the canvas starts transparent too
    }

    /// <summary>Builds an undo command for the pixels changed inside <paramref name="dirty"/>, or null if nothing changed.</summary>
    public IHistoryCommand? CommitStroke(string name, PixelRect dirty)
    {
        PixelRect rect = dirty.Intersect(new PixelRect(0, 0, _canvas.Width, _canvas.Height));
        if (rect.IsEmpty) return null;

        byte[] before = Read(_shadow, rect);
        byte[] after = Read(_canvas, rect);
        if (before.AsSpan().SequenceEqual(after)) return null; // nothing actually changed

        Copy(_canvas, _shadow, rect); // shadow now equals the committed state
        return new PixelPatchCommand(name, this, rect, before, after);
    }

    /// <summary>Used by undo/redo: overwrite pixels in BOTH canvas and shadow.</summary>
    public void WritePixels(PixelRect rect, byte[] rgba)
    {
        Upload(_canvas, rect, rgba);
        Upload(_shadow, rect, rgba);
    }

    // glReadPixels / glTexSubImage2D use a bottom-left origin; our rects are top-left.
    private static int GlY(RenderTarget target, PixelRect rect) => target.Height - (rect.Y + rect.Height);

    private static byte[] Read(RenderTarget source, PixelRect rect)
    {
        var data = new byte[rect.Width * rect.Height * 4];
        GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, source.Framebuffer);
        GL.PixelStore(PixelStoreParameter.PackAlignment, 1);
        GL.ReadPixels(rect.X, GlY(source, rect), rect.Width, rect.Height, PixelFormat.Rgba, PixelType.UnsignedByte, data);
        return data;
    }

    private static void Upload(RenderTarget target, PixelRect rect, byte[] data)
    {
        GL.BindTexture(TextureTarget.Texture2D, target.Texture);
        GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1);
        GL.TexSubImage2D(TextureTarget.Texture2D, 0, rect.X, GlY(target, rect), rect.Width, rect.Height,
            PixelFormat.Rgba, PixelType.UnsignedByte, data);
    }

    private static void Copy(RenderTarget from, RenderTarget to, PixelRect rect)
    {
        int y0 = GlY(from, rect);
        GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, from.Framebuffer);
        GL.BindFramebuffer(FramebufferTarget.DrawFramebuffer, to.Framebuffer);
        GL.BlitFramebuffer(rect.X, y0, rect.Right, y0 + rect.Height,
                           rect.X, y0, rect.Right, y0 + rect.Height,
                           ClearBufferMask.ColorBufferBit, BlitFramebufferFilter.Nearest);
    }

    public void Dispose() => _shadow.Dispose();
}

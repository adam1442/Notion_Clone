using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Gpu;

namespace PaintApp.Rendering;

/// <summary>Two same-size <see cref="RenderTarget"/>s that swap after each pass (lesson 38): the GPU face of <see cref="PingPong{T}"/>.</summary>
public sealed class PingPongTarget : IDisposable
{
    private readonly RenderTarget _a;
    private readonly RenderTarget _b;

    public PingPongTarget(int width, int height)
    {
        _a = new RenderTarget(width, height);
        _b = new RenderTarget(width, height);
        Pair = new PingPong<RenderTarget>(_a, _b);
    }

    public PingPong<RenderTarget> Pair { get; }

    public int Width => _a.Width;

    public int Height => _a.Height;

    /// <summary>The newest finished image.</summary>
    public RenderTarget Current => Pair.Read;

    /// <summary>Binds Write, lets <paramref name="draw"/> sample <c>Read</c> (it gets <c>Read.Texture</c> and the pass index), then swaps. Blending is switched off: a pass writes final colors.</summary>
    public void Pass(Action<int, int> draw, int passIndex = 0)
    {
        GpuBlendState.Off();
        Pair.Write.Bind();
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, Pair.Read.Texture);
        draw(Pair.Read.Texture, passIndex);
        Pair.Swap();
    }

    public void Dispose()
    {
        _a.Dispose();
        _b.Dispose();
    }
}

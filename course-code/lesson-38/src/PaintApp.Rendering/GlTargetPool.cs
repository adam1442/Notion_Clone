using PaintApp.Core.Gpu;

namespace PaintApp.Rendering;

/// <summary>The scratch <see cref="RenderTarget"/>s of the compositors, leased instead of created per frame (lesson 38). Needs a current GL context for every call.</summary>
public sealed class GlTargetPool(int maxIdle = 8) : IDisposable
{
    private readonly TargetPool<RenderTarget> _pool = new((w, h) => new RenderTarget(w, h), t => t.Dispose(), maxIdle);

    public TargetPool<RenderTarget> Pool => _pool;

    /// <summary>The content of a leased target is undefined: clear it or overwrite all of it.</summary>
    public RenderTarget Lease(int width, int height) => _pool.Lease(width, height);

    public void Return(RenderTarget target) => _pool.Return(target);

    public void Dispose() => _pool.Dispose();
}

using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;

namespace PaintApp.Rendering;

/// <summary>
/// GPU twin of <c>PixelCompositor</c> for the modes that fixed-function blending can express (NOT RUN on a GPU yet).
///   Over : glBlendFunc(ONE, ONE_MINUS_SRC_ALPHA)    = src + dst * (1 - src.a)
///   Erase: glBlendFunc(ZERO, ONE_MINUS_SRC_ALPHA)   =       dst * (1 - src.a)
/// Every pass that writes into the canvas or a layer asks this class instead of calling <c>GL.BlendFunc</c> itself.
/// </summary>
public static class GpuBlendState
{
    public static void UseOver()
    {
        GL.Enable(EnableCap.Blend);
        GL.BlendFunc(BlendingFactor.One, BlendingFactor.OneMinusSrcAlpha);
    }

    public static void UseErase()
    {
        GL.Enable(EnableCap.Blend);
        GL.BlendFunc(BlendingFactor.Zero, BlendingFactor.OneMinusSrcAlpha);
    }

    public static void Apply(BrushMode mode)
    {
        switch (mode)
        {
            case BrushMode.Paint: UseOver(); break;
            case BrushMode.Erase: UseErase(); break;
            default: throw new ArgumentOutOfRangeException(nameof(mode), mode, "Unknown brush mode.");
        }
    }

    public static void Off() => GL.Disable(EnableCap.Blend);
}

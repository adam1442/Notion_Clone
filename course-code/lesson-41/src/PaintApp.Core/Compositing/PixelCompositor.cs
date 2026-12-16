using System.Numerics;
using PaintApp.Core.Brushes;

namespace PaintApp.Core.Compositing;

/// <summary>
/// THE single place (CPU reference) for "put a premultiplied source pixel on a premultiplied destination pixel".
/// Before lesson 17b the same two formulas were typed in <c>LayerCompositor</c> and <c>LayerPainter</c> (and twice more as GLSL / GL state),
/// so adding Blend Modes would have meant editing four places and hoping they stay equal. Now every CPU caller goes through here;
/// the GPU twin is <c>GpuBlendState</c> (fixed-function) in lesson 17b and the blend shader in lesson 18.
///   Paint (source-over): out = s + d * (1 - s.a)        Erase: out = d * (1 - s.a)
/// Both take and return PREMULTIPLIED colors (each 0..1).
/// </summary>
public static class PixelCompositor
{
    public static Vector4 Over(Vector4 src, Vector4 dst) => src + dst * (1f - src.W);

    public static Vector4 Erase(Vector4 src, Vector4 dst) => dst * (1f - src.W);

    /// <summary>
    /// Source-over with a blend mode (our implementation of the W3C "general formula", Compositing and Blending Level 1, §9/§10):
    ///   Cs' = (1 - ab) * Cs + ab * B(Cb, Cs)          (B works on STRAIGHT colors)
    ///   ao  = as + ab * (1 - as)
    ///   ao * Co = as * Cs' + (1 - as) * ab * Cb
    /// written for premultiplied pixels:  co = s.rgb * (1 - ab) + d.rgb * (1 - as) + as * ab * B(Cb, Cs).
    /// Normal gives B = Cs, i.e. exactly <see cref="Over"/>. The alpha never depends on the mode.
    /// </summary>
    public static Vector4 Composite(BlendMode mode, Vector4 src, Vector4 dst)
    {
        if (mode == BlendMode.Normal) return Over(src, dst);

        float sa = src.W, ba = dst.W;
        if (sa <= 0f) return dst;      // nothing to paint
        if (ba <= 0f) return src;      // nothing behind: the formula keeps only (1 - ab) * Cs = Cs

        var srcRgb = new Vector3(src.X, src.Y, src.Z);
        var dstRgb = new Vector3(dst.X, dst.Y, dst.Z);
        Vector3 cs = Vector3.Clamp(srcRgb / sa, Vector3.Zero, Vector3.One);   // un-premultiply; rounding may push a value just above 1
        Vector3 cb = Vector3.Clamp(dstRgb / ba, Vector3.Zero, Vector3.One);
        Vector3 mixed = BlendMath.Blend(mode, cb, cs);

        Vector3 co = srcRgb * (1f - ba) + dstRgb * (1f - sa) + mixed * (sa * ba);
        return new Vector4(co, sa + ba * (1f - sa));
    }

    /// <summary>Paint uses the blend mode; Erase ignores it (there is no color to blend).</summary>
    public static Vector4 Apply(BrushMode mode, BlendMode blend, Vector4 src, Vector4 dst) =>
        mode == BrushMode.Erase ? Erase(src, dst) : Composite(blend, src, dst);

    /// <summary>Picks the formula for a brush mode. An unknown mode is a programming error, not a silent "paint".</summary>
    public static Vector4 Apply(BrushMode mode, Vector4 src, Vector4 dst) => mode switch
    {
        BrushMode.Paint => Over(src, dst),
        BrushMode.Erase => Erase(src, dst),
        _ => throw new ArgumentOutOfRangeException(nameof(mode), mode, "Unknown brush mode."),
    };
}

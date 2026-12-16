using System.Numerics;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Layers;

/// <summary>
/// CPU reference for "show all layers as one picture". Our formula (premultiplied alpha; the layer's BlendMode since lesson 18):
///   src = layerPixel * layer.Opacity           (color AND alpha are scaled)
///   out = src + dst * (1 - src.a)               ("over")
/// Layers are visited bottom to top; hidden layers and layers with Opacity 0 are skipped.
/// The GPU compositor must give the same numbers (the same formula in a shader with blend function ONE, ONE_MINUS_SRC_ALPHA).
/// </summary>
public static class LayerCompositor
{
    /// <summary>Kept for callers and tests; the formula now lives in <see cref="PixelCompositor"/> (lesson 17b).</summary>
    public static Vector4 Over(Vector4 src, Vector4 dst) => PixelCompositor.Over(src, dst);

    /// <summary>One pixel of the flattened picture (premultiplied, each 0..1).</summary>
    public static Vector4 FlattenPixel(IReadOnlyList<Layer> layers, int x, int y)
    {
        Vector4 result = Vector4.Zero;
        foreach (Layer layer in layers)
        {
            if (!layer.Visible || layer.Opacity <= 0f) continue;
            var surface = AsCpu(layer);
            result = PixelCompositor.Composite(layer.BlendMode, surface.Pixel(x, y) * layer.Opacity, result);
        }

        return result;
    }

    /// <summary>Straight RGBA8 (row 0 = top) of the rectangle over an opaque paper color.</summary>
    public static byte[] ToRgba(IReadOnlyList<Layer> layers, PixelRect rect, Vector3 paper)
    {
        var rgba = new byte[rect.Width * rect.Height * 4];
        for (int row = 0; row < rect.Height; row++)
        {
            for (int col = 0; col < rect.Width; col++)
            {
                Vector4 p = FlattenPixel(layers, rect.X + col, rect.Y + row);
                Vector3 c = new Vector3(p.X, p.Y, p.Z) + paper * (1f - p.W);
                int i = (row * rect.Width + col) * 4;
                rgba[i] = CpuLayerSurface.ToByte(c.X);
                rgba[i + 1] = CpuLayerSurface.ToByte(c.Y);
                rgba[i + 2] = CpuLayerSurface.ToByte(c.Z);
                rgba[i + 3] = 255;
            }
        }

        return rgba;
    }

    /// <summary>The CPU reference works with any <see cref="ICpuPixels"/> surface (dense or tiled); for GPU layers use the GPU compositor.</summary>
    internal static ICpuPixels AsCpu(Layer layer) =>
        layer.Surface as ICpuPixels ?? throw new NotSupportedException("The CPU compositor needs a surface with in-memory pixels (ICpuPixels).");
}

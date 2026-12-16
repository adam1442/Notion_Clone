using System.Numerics;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Layers;

/// <summary>
/// CPU reference for "show the whole tree as one picture" (design ours; the GPU twin is <c>GpuTreeCompositor</c>).
/// Per pixel, children bottom to top, premultiplied colors. For a node with  k = Opacity * maskCoverage(x, y):
///   Layer                 : out = PixelCompositor.Composite(layer.BlendMode, pixel * k, out)
///   Group, isolated       : g   = (children composited over TRANSPARENT);  out = PixelCompositor.Composite(group.BlendMode, g * k, out)
///   Group, Pass Through   : full = (children composited over the CURRENT out);  out = lerp(out, full, k)
/// Hidden nodes and nodes with Opacity 0 are skipped (a hidden group hides everything inside it). A disabled mask counts as 1.
/// With k = 1 a Pass Through group changes nothing at all: its children behave as if the folder did not exist.
/// For Pass Through with k &lt; 1 the lerp is OUR definition (Photoshop's exact formula is not public); it has the two properties we
/// want: k = 0 gives the untouched backdrop, k = 1 gives the children's full effect, and in between it is a straight mix.
/// </summary>
public static class TreeCompositor
{
    /// <summary>One pixel of the flattened document (premultiplied, each 0..1). The root's own opacity, mask and mode are ignored.</summary>
    public static Vector4 FlattenPixel(LayerGroup root, int x, int y) => CompositeNodes(root.Children, x, y, Vector4.Zero);

    /// <summary>Opacity times mask coverage at one pixel.</summary>
    public static float Amount(ILayerNode node, int x, int y)
    {
        float k = node.Opacity;
        if (k > 0f && node.Mask is { Enabled: true } mask) k *= LayerMask.Coverage(CpuPixels(mask.Surface).Pixel(x, y));
        return k;
    }

    /// <summary>Composites a list of nodes (bottom to top) over <paramref name="backdrop"/> at one pixel. Public since lesson 22: the artboard compositor reuses it for every node that is not a board.</summary>
    public static Vector4 CompositeNodes(IReadOnlyList<ILayerNode> nodes, int x, int y, Vector4 backdrop)
    {
        Vector4 result = backdrop;
        foreach (ILayerNode node in nodes)
        {
            if (!node.Visible || node.Opacity <= 0f) continue;
            float k = Amount(node, x, y);
            if (k <= 0f) continue;

            switch (node)
            {
                case Layer layer:
                    result = PixelCompositor.Composite(layer.BlendMode, CpuPixels(layer.Surface).Pixel(x, y) * k, result);
                    break;
                case LayerGroup { PassThrough: true } group:
                    Vector4 full = CompositeNodes(group.Children, x, y, result);
                    result = Vector4.Lerp(result, full, k);
                    break;
                case LayerGroup group:
                    Vector4 inner = CompositeNodes(group.Children, x, y, Vector4.Zero);
                    result = PixelCompositor.Composite(group.BlendMode, inner * k, result);
                    break;
                default:
                    throw new NotSupportedException($"Unknown node type {node.GetType().Name}.");
            }
        }

        return result;
    }

    /// <summary>Straight RGBA8 (row 0 = top) of the rectangle over an opaque paper color.</summary>
    public static byte[] ToRgba(LayerGroup root, PixelRect rect, Vector3 paper)
    {
        var rgba = new byte[rect.Width * rect.Height * 4];
        for (int row = 0; row < rect.Height; row++)
        {
            for (int col = 0; col < rect.Width; col++)
            {
                Vector4 p = FlattenPixel(root, rect.X + col, rect.Y + row);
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

    private static ICpuPixels CpuPixels(ILayerSurface surface) =>
        surface as ICpuPixels ?? throw new NotSupportedException("The CPU compositor needs ICpuPixels surfaces.");
}

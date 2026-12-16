using System.Numerics;
using PaintApp.Core.Compositing;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Artboards;

/// <summary>What an artboard export contains.</summary>
public enum ExportScope
{
    /// <summary>Only the board: its background and its own layers, clipped to the bounds. Nothing from other boards or loose layers.</summary>
    ArtboardOnly,

    /// <summary>Everything visible on the canvas inside the board's rectangle (overlapping boards and loose layers included). The "include overlapping areas" choice of Photoshop's Artboards To Files.</summary>
    AsOnCanvas,
}

/// <summary>
/// CPU reference for "the document with artboards" (design ours; <see cref="TreeCompositor"/> is its parent). Per pixel, root children bottom to top:
/// <list type="bullet">
/// <item>an ordinary node: exactly as in <see cref="TreeCompositor"/>, never clipped (Adobe: layers outside artboards are not clipped);</item>
/// <item>an artboard group, only where the pixel is inside its Bounds:
///   inner = (children composited over the board's background);  out = Composite(group.BlendMode, inner * (Opacity * mask), out).
///   Outside the bounds the board contributes nothing, so the content it holds there is kept but invisible.</item>
/// </list>
/// The background is part of "inner", so board opacity fades the background together with the content.
/// </summary>
public static class ArtboardCompositor
{
    public static Vector4 FlattenPixel(PaintDocument document, int x, int y)
    {
        Vector4 result = Vector4.Zero;
        foreach (ILayerNode node in document.Tree.Root.Children)
        {
            if (!node.Visible || node.Opacity <= 0f) continue;

            if (document.Artboards.Of(node) is { } board)
            {
                if (!Inside(board.Bounds, x, y)) continue;
                Vector4 source = BoardPixel(board, x, y);
                if (source.W <= 0f) continue;
                result = PixelCompositor.Composite(board.Group.BlendMode, source, result);
            }
            else
            {
                result = TreeCompositor.CompositeNodes([node], x, y, result);
            }
        }

        return result;
    }

    /// <summary>The board alone at one pixel (premultiplied). The caller guarantees the pixel is inside the bounds. Ignores the board's Visible flag on purpose (see <see cref="Render"/>).</summary>
    public static Vector4 BoardPixel(Artboard board, int x, int y)
    {
        float k = TreeCompositor.Amount(board.Group, x, y);
        if (k <= 0f) return Vector4.Zero;
        Vector4 inner = TreeCompositor.CompositeNodes(board.Group.Children, x, y, board.Background.Premultiplied);
        return inner * k;
    }

    /// <summary>
    /// Straight RGBA8 of the board's rectangle, row 0 = top, size Bounds.Width × Bounds.Height. The alpha channel is kept
    /// (a transparent background exports transparent). A hidden board is still rendered: hiding is a view choice, exporting is an explicit request;
    /// a batch exporter decides itself whether to skip hidden boards.
    /// </summary>
    public static byte[] Render(PaintDocument document, Artboard board, ExportScope scope)
    {
        PixelRect r = board.Bounds;
        var rgba = new byte[r.Width * r.Height * 4];
        for (int row = 0; row < r.Height; row++)
        {
            for (int col = 0; col < r.Width; col++)
            {
                int x = r.X + col;
                int y = r.Y + row;
                Vector4 p = scope == ExportScope.ArtboardOnly ? BoardPixel(board, x, y) : FlattenPixel(document, x, y);
                ToStraight(p, rgba.AsSpan((row * r.Width + col) * 4, 4));
            }
        }

        return rgba;
    }

    /// <summary>Premultiplied float pixel → straight RGBA8 (fully transparent becomes 0,0,0,0).</summary>
    public static void ToStraight(Vector4 premultiplied, Span<byte> rgba)
    {
        byte a = CpuLayerSurface.ToByte(premultiplied.W);
        if (a == 0)
        {
            rgba[0] = rgba[1] = rgba[2] = rgba[3] = 0;
            return;
        }

        float inverse = 1f / premultiplied.W;
        rgba[0] = CpuLayerSurface.ToByte(premultiplied.X * inverse);
        rgba[1] = CpuLayerSurface.ToByte(premultiplied.Y * inverse);
        rgba[2] = CpuLayerSurface.ToByte(premultiplied.Z * inverse);
        rgba[3] = a;
    }

    private static bool Inside(PixelRect r, int x, int y) => x >= r.X && x < r.Right && y >= r.Y && y < r.Bottom;
}

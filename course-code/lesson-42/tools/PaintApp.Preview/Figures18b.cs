using System.Numerics;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Preview;

/// <summary>
/// l18b-passthrough: left = group "Pass Through", right = the same group isolated. The disc inside is Multiply. Over striped paper.
/// l18b-mask: three tiles: the layer alone, its mask (white shows, black hides), and the result over a checkerboard.
/// All produced by the CPU reference (TreeCompositor), not by a GPU and not by Photoshop.
/// </summary>
public static class Figures18b
{
    private const int TileW = 160, TileH = 110, Gap = 8;

    public static IEnumerable<RawFigure> Raw
    {
        get
        {
            yield return PassThroughPair();
            yield return MaskTriple();
        }
    }

    private static (LayerTreeEditor Editor, LayerTree Tree) NewDocument()
    {
        var tree = new LayerTree();
        return (new LayerTreeEditor(tree, new UndoStack(), new CpuLayerSurfaceFactory(), new CanvasSize(TileW, TileH)), tree);
    }

    private static void Paint(Layer layer, Func<int, int, Vector4> straightColor)
    {
        var surface = (CpuLayerSurface)layer.Surface;
        for (int y = 0; y < TileH; y++)
        {
            for (int x = 0; x < TileW; x++)
            {
                Vector4 c = straightColor(x, y);
                surface.SetPixel(x, y, new Vector4(c.X * c.W, c.Y * c.W, c.Z * c.W, c.W));
            }
        }
    }

    private static Vector3 Checker(int x, int y) => ((x / 8 + y / 8) & 1) == 0 ? new Vector3(0.92f) : new Vector3(0.74f);

    /// <summary>Flattened tile as straight RGB over the given paper.</summary>
    private static byte[] Render(LayerTree tree, Func<int, int, Vector3> paper)
    {
        var rgba = new byte[TileW * TileH * 4];
        for (int y = 0; y < TileH; y++)
        {
            for (int x = 0; x < TileW; x++)
            {
                Vector4 p = TreeCompositor.FlattenPixel(tree.Root, x, y);
                Vector3 c = new Vector3(p.X, p.Y, p.Z) + paper(x, y) * (1f - p.W);
                int i = (y * TileW + x) * 4;
                rgba[i] = CpuLayerSurface.ToByte(c.X);
                rgba[i + 1] = CpuLayerSurface.ToByte(c.Y);
                rgba[i + 2] = CpuLayerSurface.ToByte(c.Z);
                rgba[i + 3] = 255;
            }
        }

        return rgba;
    }

    private static RawFigure Compose(string name, params byte[][] tiles)
    {
        int width = tiles.Length * TileW + (tiles.Length + 1) * Gap;
        int height = TileH + 2 * Gap;
        var rgba = new byte[width * height * 4];
        for (int i = 0; i < rgba.Length; i += 4)
        {
            rgba[i] = rgba[i + 1] = rgba[i + 2] = 40;
            rgba[i + 3] = 255;
        }

        for (int t = 0; t < tiles.Length; t++)
        {
            int left = Gap + t * (TileW + Gap);
            for (int y = 0; y < TileH; y++) Array.Copy(tiles[t], y * TileW * 4, rgba, ((Gap + y) * width + left) * 4, TileW * 4);
        }

        return new RawFigure(name, width, height, rgba);
    }

    private static RawFigure PassThroughPair()
    {
        byte[] Make(bool passThrough)
        {
            var (editor, tree) = NewDocument();
            Layer paper = editor.AddLayer();
            Paint(paper, (x, y) => (y / 14) % 2 == 0 ? new Vector4(1f, 0.62f, 0.12f, 1f) : new Vector4(0.55f, 0.85f, 1f, 1f));   // orange / light-blue stripes

            LayerGroup group = editor.AddGroup();
            Layer disc = editor.AddLayer(group);
            Paint(disc, (x, y) => Vector2.Distance(new Vector2(x, y), new Vector2(TileW / 2f, TileH / 2f)) < 42f ? new Vector4(0.2f, 0.35f, 0.95f, 1f) : Vector4.Zero);
            editor.SetBlendMode(disc, BlendMode.Multiply);
            editor.SetPassThrough(group, passThrough);
            return Render(tree, (_, _) => Vector3.One);
        }

        return Compose("l18b-passthrough", Make(true), Make(false));
    }

    private static RawFigure MaskTriple()
    {
        var (editor, tree) = NewDocument();
        Layer layer = editor.AddLayer();
        Paint(layer, (x, y) => new Vector4(0.95f - 0.5f * x / TileW, 0.25f + 0.4f * y / TileH, 0.2f + 0.6f * x / TileW, 1f));

        byte[] alone = Render(tree, Checker);

        LayerMask mask = editor.AddMask(layer, MaskFill.HideAll)!;
        var surface = (CpuLayerSurface)mask.Surface;
        for (int y = 0; y < TileH; y++)
        {
            for (int x = 0; x < TileW; x++)
            {
                float d = Vector2.Distance(new Vector2(x, y), new Vector2(TileW / 2f, TileH / 2f));
                float g = Math.Clamp((52f - d) / 26f, 0f, 1f);   // white disc, soft edge
                surface.SetPixel(x, y, new Vector4(g, g, g, 1f));
            }
        }

        var maskTile = new byte[TileW * TileH * 4];
        for (int i = 0; i < TileW * TileH; i++)
        {
            Vector4 p = surface.Pixel(i % TileW, i / TileW);
            maskTile[i * 4] = maskTile[i * 4 + 1] = maskTile[i * 4 + 2] = CpuLayerSurface.ToByte(p.X);
            maskTile[i * 4 + 3] = 255;
        }

        return Compose("l18b-mask", alone, maskTile, Render(tree, Checker));
    }
}

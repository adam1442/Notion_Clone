using System.IO.Compression;
using System.Numerics;
using PaintApp.Core.Compositing;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Preview;

/// <summary>
/// l19-roundtrip: three tiles. Left: the document in memory. Middle: the same document written to a .paintdoc and read back (identical pixels, checked below).
/// Right: the file with ONE damaged layer (a flipped byte in the disc layer) opened with RecoverCorrupt: the other layers survive, the damaged one is empty.
/// CPU reference only; no GPU and no Photoshop involved.
/// </summary>
public static class Figures19
{
    private const int TileW = 160, TileH = 110, Gap = 8;

    public static IEnumerable<RawFigure> Raw
    {
        get
        {
            var (editor, tree) = NewDocument();
            Layer paper = editor.AddLayer(name: "Paper");
            Paint(paper, (x, y) => new Vector4(0.96f - 0.3f * x / TileW, 0.9f - 0.2f * y / TileH, 0.75f + 0.2f * y / TileH, 1f));
            Layer disc = editor.AddLayer(name: "Disc");
            Paint(disc, (x, y) => Vector2.Distance(new Vector2(x, y), new Vector2(TileW / 2f, TileH / 2f)) < 38f ? new Vector4(0.9f, 0.25f, 0.2f, 1f) : Vector4.Zero);
            editor.SetBlendMode(disc, BlendMode.Multiply);
            Layer stripe = editor.AddLayer(name: "Stripe");
            Paint(stripe, (x, y) => Math.Abs(y - (TileH * 0.5f + 0.35f * (x - TileW / 2f))) < 6f ? new Vector4(0.1f, 0.3f, 0.7f, 1f) : Vector4.Zero);

            var doc = new PaintDocument(new CanvasSize(TileW, TileH), tree);
            using var file = new MemoryStream();
            DocumentWriter.Write(DocumentSnapshot.Capture(doc, SurfaceRowOrder.TopFirst), file);

            byte[] original = Render(tree);
            byte[] reopened = Render(DocumentReader.Read(new MemoryStream(file.ToArray()), new CpuLayerSurfaceFactory()).Document.Tree);
            if (!original.AsSpan().SequenceEqual(reopened)) throw new InvalidOperationException("The reopened document differs from the original.");

            using (var zip = new ZipArchive(file, ZipArchiveMode.Update, leaveOpen: true))
            {
                ZipArchiveEntry entry = zip.GetEntry("layers/0002.rgba")!;
                byte[] data;
                using (var ms = new MemoryStream())
                {
                    using (Stream s = entry.Open()) s.CopyTo(ms);
                    data = ms.ToArray();
                }

                data[(TileW * TileH / 2 + TileW / 2) * 4] ^= 0x40;   // one flipped bit-pattern in the middle of the disc
                entry.Delete();
                using Stream target = zip.CreateEntry("layers/0002.rgba").Open();
                target.Write(data);
            }

            DocumentLoadResult damaged = DocumentReader.Read(new MemoryStream(file.ToArray()), new CpuLayerSurfaceFactory(), new LoadOptions(RecoverCorrupt: true));
            if (damaged.Warnings.Count != 1) throw new InvalidOperationException("Expected exactly one warning.");

            yield return Compose("l19-roundtrip", original, reopened, Render(damaged.Document.Tree));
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

    private static byte[] Render(LayerTree tree)
    {
        var rgba = new byte[TileW * TileH * 4];
        for (int y = 0; y < TileH; y++)
        {
            for (int x = 0; x < TileW; x++)
            {
                Vector4 p = TreeCompositor.FlattenPixel(tree.Root, x, y);
                Vector3 paper = ((x / 8 + y / 8) & 1) == 0 ? new Vector3(0.92f) : new Vector3(0.74f);   // checkerboard shows transparency
                Vector3 c = new Vector3(p.X, p.Y, p.Z) + paper * (1f - p.W);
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
}

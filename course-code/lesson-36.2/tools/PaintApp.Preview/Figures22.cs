using System.Numerics;
using PaintApp.Core.Artboards;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Preview;

/// <summary>
/// Lesson 22. Two CPU-reference pictures of the same document (three artboards, one loose "note" layer):
/// l22-clipping: left = the layer tree WITHOUT artboard rules (nothing clipped, no backgrounds), right = with artboards (content clipped to the boards, backgrounds painted, the note is NOT clipped).
/// l22-export: the three boards exported alone (ExportScope.ArtboardOnly); transparent pixels are shown over a checkerboard.
/// Not a photo of the app and not Photoshop.
/// </summary>
public static class Figures22
{
    private const int W = 240, H = 150, Gap = 8;

    public static IEnumerable<RawFigure> Raw
    {
        get
        {
            (PaintDocument doc, Artboard[] boards) = Scene();
            byte[] before = Render(W, H, (x, y) => TreeCompositor.FlattenPixel(doc.Tree.Root, x, y), null);
            byte[] after = Render(W, H, (x, y) => ArtboardCompositor.FlattenPixel(doc, x, y), boards);
            yield return Compose("l22-clipping", [(before, W, H), (after, W, H)]);

            var tiles = new List<(byte[], int, int)>();
            foreach (Artboard b in boards)
            {
                byte[] straight = ArtboardCompositor.Render(doc, b, ExportScope.ArtboardOnly);
                tiles.Add((OverChecker(straight, b.Bounds.Width, b.Bounds.Height), b.Bounds.Width, b.Bounds.Height));
            }

            yield return Compose("l22-export", [.. tiles]);
        }
    }

    private static (PaintDocument, Artboard[]) Scene()
    {
        var tree = new LayerTree();
        var history = new UndoStack();
        var size = new CanvasSize(W, H);
        var factory = new CpuLayerSurfaceFactory();
        var layers = new LayerTreeEditor(tree, history, factory, size);
        Layer note = layers.AddLayer(name: "Note");
        var doc = new PaintDocument(size, tree);
        var editor = new ArtboardEditor(doc, history, factory);

        Artboard phone = editor.Add(new PixelRect(12, 12, 70, 126), "Phone", ArtboardBackground.White)!;
        Artboard banner = editor.Add(new PixelRect(100, 12, 128, 50), "Banner", new ArtboardBackground(30, 50, 110, 255))!;
        Artboard card = editor.Add(new PixelRect(100, 56, 90, 82), "Card")!;

        Disc((CpuLayerSurface)Layer(phone).Surface, 47, 70, 52, new Vector4(0.15f, 0.45f, 0.95f, 1f));        // spills over every edge of the phone
        for (int i = 0; i < 6; i++) Rect((CpuLayerSurface)Layer(banner).Surface, 96 + i * 26, 0, 12, 150, new Vector4(1f, 0.6f, 0.1f, 1f));   // stripes run off the canvas
        Rect((CpuLayerSurface)Layer(card).Surface, 90, 40, 60, 140, new Vector4(0.2f, 0.7f, 0.35f, 1f));       // overlaps the banner and runs below the board
        Rect((CpuLayerSurface)note.Surface, 70, 100, 60, 40, new Vector4(1f, 0.9f, 0.3f, 1f));                // loose: crosses the Phone's edge, never clipped
        return (doc, [phone, banner, card]);
    }

    private static Layer Layer(Artboard b) => (Layer)b.Group.Children[0];

    private static void Disc(CpuLayerSurface s, int cx, int cy, int r, Vector4 color)
    {
        for (int y = 0; y < s.Height; y++)
        {
            for (int x = 0; x < s.Width; x++)
            {
                if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) s.SetPixel(x, y, color);
            }
        }
    }

    private static void Rect(CpuLayerSurface s, int x, int y, int w, int h, Vector4 color) => s.Fill(new PixelRect(x, y, w, h), color);

    private static Vector3 Checker(int x, int y) => ((x / 8 + y / 8) & 1) == 0 ? new Vector3(0.92f) : new Vector3(0.74f);

    private static byte[] Render(int w, int h, Func<int, int, Vector4> flatten, Artboard[]? boards)
    {
        var rgba = new byte[w * h * 4];
        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                Vector4 p = flatten(x, y);
                Vector3 paper = new(0.28f);   // the pasteboard around the boards
                if (boards is not null && boards.Any(b => x >= b.Bounds.X && x < b.Bounds.Right && y >= b.Bounds.Y && y < b.Bounds.Bottom)) paper = Checker(x, y);
                Vector3 c = new Vector3(p.X, p.Y, p.Z) + paper * (1f - p.W);
                int i = (y * w + x) * 4;
                rgba[i] = CpuLayerSurface.ToByte(c.X);
                rgba[i + 1] = CpuLayerSurface.ToByte(c.Y);
                rgba[i + 2] = CpuLayerSurface.ToByte(c.Z);
                rgba[i + 3] = 255;
            }
        }

        if (boards is not null)
        {
            foreach (Artboard b in boards)   // thin outline so the board edge is visible even where content meets the pasteboard
            {
                for (int x = b.Bounds.X - 1; x <= b.Bounds.Right; x++) { Dot(rgba, w, h, x, b.Bounds.Y - 1); Dot(rgba, w, h, x, b.Bounds.Bottom); }
                for (int y = b.Bounds.Y - 1; y <= b.Bounds.Bottom; y++) { Dot(rgba, w, h, b.Bounds.X - 1, y); Dot(rgba, w, h, b.Bounds.Right, y); }
            }
        }

        return rgba;
    }

    private static void Dot(byte[] rgba, int w, int h, int x, int y)
    {
        if (x < 0 || y < 0 || x >= w || y >= h) return;
        int i = (y * w + x) * 4;
        rgba[i] = rgba[i + 1] = rgba[i + 2] = 235;
    }

    private static byte[] OverChecker(byte[] straight, int w, int h)
    {
        var rgba = new byte[w * h * 4];
        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                int i = (y * w + x) * 4;
                float a = straight[i + 3] / 255f;
                Vector3 paper = Checker(x, y);
                for (int c = 0; c < 3; c++) rgba[i + c] = CpuLayerSurface.ToByte(straight[i + c] / 255f * a + paper[c] * (1f - a));
                rgba[i + 3] = 255;
            }
        }

        return rgba;
    }

    private static RawFigure Compose(string name, (byte[] Rgba, int W, int H)[] tiles)
    {
        int width = tiles.Sum(t => t.W) + (tiles.Length + 1) * Gap;
        int height = tiles.Max(t => t.H) + 2 * Gap;
        var rgba = new byte[width * height * 4];
        for (int i = 0; i < rgba.Length; i += 4)
        {
            rgba[i] = rgba[i + 1] = rgba[i + 2] = 40;
            rgba[i + 3] = 255;
        }

        int left = Gap;
        foreach ((byte[] tile, int tw, int th) in tiles)
        {
            for (int y = 0; y < th; y++) Array.Copy(tile, y * tw * 4, rgba, ((Gap + y) * width + left) * 4, tw * 4);
            left += tw + Gap;
        }

        return new RawFigure(name, width, height, rgba);
    }
}

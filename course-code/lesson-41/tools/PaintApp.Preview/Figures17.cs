using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;

namespace PaintApp.Preview;

/// <summary>Left: three layers, all at 100 %. Right: the same three layers after non-destructive edits (order swapped, one layer at 35 %).</summary>
public static class Figures17
{
    private const int W = 360;
    private const int H = 110;

    public static IEnumerable<RawFigure> Raw
    {
        get
        {
            var stack = new LayerStack();
            var history = new PaintApp.Core.History.UndoStack();
            var editor = new LayerEditor(stack, history, new CpuLayerSurfaceFactory(), new CanvasSize(W, H));
            Layer paper = editor.AddLayer("Paper tint");
            ((CpuLayerSurface)paper.Surface).Fill(new PixelRect(0, 0, W, H), new Vector4(1f, 0.96f, 0.82f, 1f));

            Layer hills = editor.AddLayer("Hills");
            Paint(hills, new BrushSettings { Diameter = 38, Hardness = 0.9f, PressureControlsSize = false, Color = new Vector4(0.15f, 0.35f, 0.75f, 1f) }, 62f, 22f, 0f);

            Layer ink = editor.AddLayer("Ink");
            Paint(ink, new BrushSettings { Diameter = 18, Hardness = 1f, PressureControlsSize = false, Color = new Vector4(0.85f, 0.15f, 0.12f, 1f) }, 52f, 30f, 1.7f);

            byte[] before = LayerCompositor.ToRgba(stack.Layers, new PixelRect(0, 0, W, H), Vector3.One);

            editor.MoveTo(ink, 0 + 1);          // ink goes below the hills (index 1, just above the paper)
            editor.SetOpacity(hills, 0.35f);
            byte[] after = LayerCompositor.ToRgba(stack.Layers, new PixelRect(0, 0, W, H), Vector3.One);

            const int gap = 8;
            int width = W * 2 + gap;
            var rgba = new byte[width * H * 4];
            for (int i = 0; i < rgba.Length; i += 4) { rgba[i] = rgba[i + 1] = rgba[i + 2] = 190; rgba[i + 3] = 255; }
            for (int y = 0; y < H; y++)
            {
                Buffer.BlockCopy(before, y * W * 4, rgba, y * width * 4, W * 4);
                Buffer.BlockCopy(after, y * W * 4, rgba, (y * width + W + gap) * 4, W * 4);
            }

            yield return new RawFigure("l17-layers", width, H, rgba);
        }
    }

    private static void Paint(Layer layer, BrushSettings brush, float baseline, float amplitude, float phase)
    {
        var dabs = new List<Dab>();
        var session = new StrokeSession();
        StrokePoint At(float x) => new(new Vector2(x, baseline + amplitude * MathF.Sin((x - 30f) / 300f * 1.25f * MathF.Tau + phase)), 1f);

        session.Begin(At(30f), brush, dabs, 5);
        for (float x = 34f; x <= 330f; x += 4f) session.Extend(At(x), brush, dabs);
        session.End(brush, dabs);

        var raster = new CpuStrokeRaster(W, H);
        raster.Draw(brush, dabs);
        LayerPainter.Commit(layer, raster, brush, new PixelRect(0, 0, W, H));
    }
}

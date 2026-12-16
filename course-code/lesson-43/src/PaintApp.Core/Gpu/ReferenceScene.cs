using System.Numerics;
using PaintApp.Core.Artboards;
using PaintApp.Core.Compositing;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Gpu;

/// <summary>
/// A document built from seeded noise, in the layer-surface flavor of the caller (lesson 39): the CPU test builds it with <c>CpuLayerSurfaceFactory</c>, the GPU
/// check builds the SAME scene with <c>GpuLayerSurfaceFactory</c>, and the two renders are compared. <c>Flat</c>: four loose layers (Normal, Multiply, Screen, a masked one).
/// <c>Full</c> adds an isolated group with a mask, a Pass Through group and two artboards (one with a background, one transparent with Multiply and opacity).
/// </summary>
public static class ReferenceScene
{
    public const int Width = 64;
    public const int Height = 48;

    public static PaintDocument Build(ILayerSurfaceFactory factory, SurfaceRowOrder order, bool full)
    {
        var tree = new LayerTree();
        var history = new UndoStack();
        var size = new CanvasSize(Width, Height);
        var layers = new LayerTreeEditor(tree, history, factory, size);
        var doc = new PaintDocument(size, tree);

        Layer Add(LayerGroup? parent, string name, int seed, bool opaque, BlendMode mode, float opacity)
        {
            Layer layer = layers.AddLayer(parent, null, name);
            Fill(layer.Surface, TestPattern.Noise(Width, Height, seed, opaque), order);
            layers.SetBlendMode(layer, mode);
            layers.SetOpacity(layer, opacity);
            return layer;
        }

        void MaskWithNoise(ILayerNode node, int seed) =>
            Fill(layers.AddMask(node)!.Surface, TestPattern.Noise(Width, Height, seed, opaque: true), order);

        Add(null, "base", 1, true, BlendMode.Normal, 1f);
        Add(null, "multiply", 2, false, BlendMode.Multiply, 0.8f);
        Add(null, "screen", 3, false, BlendMode.Screen, 0.6f);
        Layer masked = Add(null, "masked", 4, false, BlendMode.Normal, 0.9f);
        MaskWithNoise(masked, 5);
        if (!full) return doc;

        LayerGroup isolated = layers.AddGroup(null, null, "isolated");
        layers.SetPassThrough(isolated, false);
        layers.SetOpacity(isolated, 0.7f);
        MaskWithNoise(isolated, 9);
        Add(isolated, "overlay", 6, false, BlendMode.Overlay, 0.9f);
        Add(isolated, "inside", 7, false, BlendMode.Normal, 1f);

        LayerGroup pass = layers.AddGroup(null, null, "pass through");
        layers.SetPassThrough(pass, true);
        layers.SetOpacity(pass, 0.5f);
        Add(pass, "difference", 8, false, BlendMode.Difference, 1f);

        var editor = new ArtboardEditor(doc, history, factory, order);
        Artboard a = editor.Add(new PixelRect(8, 8, 40, 30), "A", new ArtboardBackground(200, 220, 255, 255))!;
        Fill(((Layer)a.Group.Children[0]).Surface, TestPattern.Noise(Width, Height, 10, false), order);
        Artboard b = editor.Add(new PixelRect(30, 20, 30, 26), "B", ArtboardBackground.Transparent)!;
        Fill(((Layer)b.Group.Children[0]).Surface, TestPattern.Noise(Width, Height, 11, false), order);
        layers.SetOpacity(b.Group, 0.6f);
        layers.SetBlendMode(b.Group, BlendMode.Multiply);
        return doc;
    }

    /// <summary>Writes top-first pixels into a surface of either row order.</summary>
    public static void Fill(ILayerSurface surface, byte[] topFirst, SurfaceRowOrder order) =>
        surface.WritePixels(new PixelRect(0, 0, surface.Width, surface.Height), PixelRows.Convert(topFirst, surface.Width, surface.Height, order));

    /// <summary>The CPU reference render: <see cref="ArtboardCompositor.FlattenPixel"/> at every pixel, premultiplied RGBA8, row 0 = top.</summary>
    public static byte[] RenderCpu(PaintDocument doc)
    {
        int w = doc.Size.Width, h = doc.Size.Height;
        var rgba = new byte[w * h * 4];
        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                Vector4 p = ArtboardCompositor.FlattenPixel(doc, x, y);
                int o = (y * w + x) * 4;
                rgba[o] = CpuLayerSurface.ToByte(p.X);
                rgba[o + 1] = CpuLayerSurface.ToByte(p.Y);
                rgba[o + 2] = CpuLayerSurface.ToByte(p.Z);
                rgba[o + 3] = CpuLayerSurface.ToByte(p.W);
            }
        }

        return rgba;
    }
}

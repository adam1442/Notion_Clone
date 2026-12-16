using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Preview;

namespace PaintApp.Core.Layers;

public enum StrokeCommitStatus
{
    Committed,
    NothingChanged,
    NoLayer,
    LayerLocked,
    LayerHidden,
}

public readonly record struct StrokeCommit(StrokeCommitStatus Status, IHistoryCommand? Command);

/// <summary>
/// CPU reference of "finish a stroke on the ACTIVE layer": the stroke buffer is blended into that layer only.
///   Paint: out = s + d * (1 - s.a)      Erase: out = d * (1 - s.a)      (s = premultiplied stroke * brush opacity, d = layer pixel)
/// The undo command is the existing PixelPatchCommand, bound to the layer's surface.
/// </summary>
public static class LayerPainter
{
    public static StrokeCommit Commit(Layer? layer, CpuStrokeRaster raster, BrushSettings brush, PixelRect dirty, string name = "Brush stroke")
    {
        if (layer is null) return new(StrokeCommitStatus.NoLayer, null);
        if (layer.Locked) return new(StrokeCommitStatus.LayerLocked, null);
        if (!layer.Visible) return new(StrokeCommitStatus.LayerHidden, null);

        ICpuPixels surface = LayerCompositor.AsCpu(layer);
        if (raster.Width != surface.Width || raster.Height != surface.Height)
            throw new ArgumentException("The stroke buffer and the layer must have the same size.", nameof(raster));

        PixelRect rect = dirty.Intersect(new PixelRect(0, 0, surface.Width, surface.Height));
        if (rect.IsEmpty) return new(StrokeCommitStatus.NothingChanged, null);

        Vector4[] stroke = raster.ToPremultiplied(brush.Opacity, rect);   // lesson 31: only the dirty rectangle, not the whole canvas
        BlendMode blend = StrokeBlend.ModeOf(brush);
        byte[] before = surface.ReadPixels(rect);
        byte[] after = (byte[])before.Clone();

        for (int row = 0; row < rect.Height; row++)
        {
            for (int col = 0; col < rect.Width; col++)
            {
                Vector4 s = stroke[row * rect.Width + col];
                if (s.W <= 0f) continue;

                int i = (row * rect.Width + col) * 4;
                var d = new Vector4(before[i], before[i + 1], before[i + 2], before[i + 3]) / 255f;
                Vector4 result = PixelCompositor.Apply(brush.Mode, blend, s, d);
                after[i] = CpuLayerSurface.ToByte(result.X);
                after[i + 1] = CpuLayerSurface.ToByte(result.Y);
                after[i + 2] = CpuLayerSurface.ToByte(result.Z);
                after[i + 3] = CpuLayerSurface.ToByte(result.W);
            }
        }

        if (before.AsSpan().SequenceEqual(after)) return new(StrokeCommitStatus.NothingChanged, null);

        surface.WritePixels(rect, after);
        return new(StrokeCommitStatus.Committed, new PixelPatchCommand(name, surface, rect, before, after));
    }
}

using System.Numerics;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;

namespace PaintApp.Core.Layers;

/// <summary>
/// "Merge down" on the CPU reference. Our definition: the lower layer's pixels become  (top * top.Opacity) over bottom ;
/// the lower layer keeps ITS OWN name, opacity and visibility; a hidden top layer adds nothing (it is simply removed).
/// Exactly equal to the flattened picture only when the lower layer's Opacity is 1 (see the test and the lesson's warning).
/// One undo step: pixel patch of the lower layer + removal of the top layer.
/// </summary>
public static class CpuLayerMerge
{
    public static IHistoryCommand? MergeDown(LayerStack stack, UndoStack history, Layer top)
    {
        int index = stack.IndexOf(top);
        if (index <= 0) return null;                    // not in the stack, or already the bottom layer

        Layer bottom = stack[index - 1];
        if (bottom.Locked) return null;

        ICpuPixels bottomPixels = LayerCompositor.AsCpu(bottom);
        ICpuPixels topPixels = LayerCompositor.AsCpu(top);
        var all = new PixelRect(0, 0, bottomPixels.Width, bottomPixels.Height);

        byte[] before = bottomPixels.ReadPixels(all);
        byte[] after = (byte[])before.Clone();
        if (top.Visible && top.Opacity > 0f)
        {
            for (int y = 0; y < all.Height; y++)
            {
                for (int x = 0; x < all.Width; x++)
                {
                    Vector4 merged = PixelCompositor.Composite(top.BlendMode, topPixels.Pixel(x, y) * top.Opacity, bottomPixels.Pixel(x, y));
                    int i = (y * all.Width + x) * 4;
                    after[i] = CpuLayerSurface.ToByte(merged.X);
                    after[i + 1] = CpuLayerSurface.ToByte(merged.Y);
                    after[i + 2] = CpuLayerSurface.ToByte(merged.Z);
                    after[i + 3] = CpuLayerSurface.ToByte(merged.W);
                }
            }
        }

        bool wasActive = ReferenceEquals(stack.Active, top);
        bottomPixels.WritePixels(all, after);
        stack.Remove(top);
        if (wasActive) stack.Activate(bottom);

        var command = new CompositeCommand("Merge down",
        [
            new PixelPatchCommand("Merge pixels", bottomPixels, all, before, after),
            new RemoveLayerCommand(stack, top, index, wasActive),
        ]);
        history.Push(command);
        return command;
    }
}

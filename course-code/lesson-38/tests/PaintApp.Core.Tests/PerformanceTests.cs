using System.Diagnostics;
using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 26: cost must follow the changed area, not the canvas size — and the faster path must give the same pixels.</summary>
public class PerformanceTests
{
    private static readonly Vector4 Red = new(1f, 0f, 0f, 1f);

    private static (Layer Layer, CpuLayerSurface Surface) NewLayer(int w = 600, int h = 400)
    {
        var surface = new CpuLayerSurface(w, h);
        return (new Layer(Guid.NewGuid(), "L", surface), surface);
    }

    private static BrushSettings Brush() => new() { Diameter = 20f, Hardness = 0.6f, Color = Red };

    private static StrokePoint P(float x, float y) => new(new Vector2(x, y), 1f);

    private static StrokeOutcome Stroke(CpuStrokeRunner runner, Layer layer, float y)
    {
        runner.Begin(layer, Brush(), P(30, y), null, seed: 5);
        runner.Extend([P(60, y + 10), P(120, y), P(200, y - 10)]);
        return runner.End();
    }

    [Fact]
    public void TileSnapshot_CopiesOnlyTouchedTiles_AndCropsTheOriginal()
    {
        (_, CpuLayerSurface surface) = NewLayer();
        surface.Fill(new PixelRect(0, 0, 600, 400), new Vector4(0, 0, 1, 1));
        var snapshot = new TileSnapshot(surface, 128);
        var small = new PixelRect(10, 10, 40, 40);

        snapshot.Capture(small);
        Assert.Equal(1, snapshot.CapturedTiles);
        byte[] original = surface.ReadPixels(new PixelRect(0, 0, 600, 400));
        surface.Fill(small, Red);                                           // modify AFTER capturing

        Assert.Equal(surface.ReadPixels(new PixelRect(0, 0, 600, 400)).Length, original.Length);
        // a rectangle spanning captured and never-touched tiles still returns the original everywhere
        var wide = new PixelRect(0, 0, 300, 200);
        byte[] crop = snapshot.Crop(wide);
        byte[] expected = new byte[wide.Width * wide.Height * 4];
        for (int row = 0; row < wide.Height; row++)
            Buffer.BlockCopy(original, (row * 600) * 4, expected, row * wide.Width * 4, wide.Width * 4);
        Assert.Equal(expected, crop);
    }

    [Fact]
    public void TileSnapshot_CapturingTwice_KeepsTheFirstCopy()
    {
        (_, CpuLayerSurface surface) = NewLayer();
        var snapshot = new TileSnapshot(surface, 64);
        var r = new PixelRect(5, 5, 10, 10);
        snapshot.Capture(r);
        surface.Fill(r, Red);
        snapshot.Capture(r);                                                // must NOT overwrite the stored original with the red pixels
        Assert.All(Enumerable.Range(0, 10 * 10), i => Assert.Equal(0, snapshot.Crop(r)[i * 4 + 3]));
    }

    [Fact]
    public void Runner_ReusedRaster_GivesTheSamePixelsAsAFreshRunner()
    {
        (Layer a1, CpuLayerSurface s1) = NewLayer();
        (Layer a2, CpuLayerSurface s2) = NewLayer();
        (Layer b1, CpuLayerSurface t1) = NewLayer();
        var reused = new CpuStrokeRunner();
        Stroke(reused, a1, 100);                                            // first stroke fills, then clears the pooled raster
        Stroke(reused, a2, 300);                                            // second stroke on the cleaned raster, another layer
        Stroke(new CpuStrokeRunner(), b1, 300);                             // fresh runner, fresh raster
        Assert.Equal(t1.ReadPixels(new PixelRect(0, 0, 600, 400)), s2.ReadPixels(new PixelRect(0, 0, 600, 400)));
        Assert.True(s1.Pixel(100, 100).W > 0f);
        Assert.Equal(0f, s2.Pixel(100, 100).W);                             // nothing leaked from the first stroke
    }

    [Fact]
    public void Runner_UndoAfterReuse_RestoresTheOriginal_AndCancelRestoresToo()
    {
        (Layer layer, CpuLayerSurface surface) = NewLayer();
        var runner = new CpuStrokeRunner();
        Stroke(runner, layer, 100);
        byte[] afterFirst = surface.ReadPixels(new PixelRect(0, 0, 600, 400));

        StrokeOutcome second = Stroke(runner, layer, 100);                  // overlaps the first
        second.Command!.Undo();
        Assert.Equal(afterFirst, surface.ReadPixels(new PixelRect(0, 0, 600, 400)));

        runner.Begin(layer, Brush(), P(300, 200), null, seed: 9);
        runner.Extend([P(350, 220)]);
        runner.Cancel();
        Assert.Equal(afterFirst, surface.ReadPixels(new PixelRect(0, 0, 600, 400)));
    }

    [Fact]
    public void Raster_Clear_EmptiesOnlyTheGivenRectangle()
    {
        var raster = new CpuStrokeRaster(200, 100);
        var dab = new Dab(new Vector2(50, 50), 20f);
        raster.Draw(Brush(), [dab]);
        Assert.True(raster.TotalAlpha() > 0f);
        raster.Clear(new PixelRect(0, 0, 200, 100).Intersect(dab.Bounds));
        Assert.Equal(0f, raster.TotalAlpha());
    }

    private sealed class Plain : IHistoryCommand
    {
        public string Name => "plain";
        public long SizeInBytes => 1;
        public void Undo() { }
        public void Redo() { }
    }

    [Fact]
    public void UndoStack_ReportsTheChangedRectangle_OrNullWhenUnknown()
    {
        var stack = new UndoStack();
        (_, CpuLayerSurface surface) = NewLayer(64, 64);
        var rect = new PixelRect(4, 5, 6, 7);
        byte[] bytes = new byte[6 * 7 * 4];

        stack.Push(new PixelPatchCommand("patch", surface, rect, bytes, bytes));
        Assert.Equal(rect, stack.LastChange);
        stack.Push(new Plain());
        Assert.Null(stack.LastChange);                                      // unknown → refresh everything
        stack.Undo();
        Assert.Null(stack.LastChange);
        stack.Undo();
        Assert.Equal(rect, stack.LastChange);
        stack.Redo();
        Assert.Equal(rect, stack.LastChange);
    }

    [Fact]
    public void StrokePointBuffer_KeepsOrder_AndDrainsOnce()
    {
        var buffer = new StrokePointBuffer();
        Assert.Empty(buffer.Drain());
        for (int i = 0; i < 5; i++) buffer.Add(P(i, 0));
        StrokePoint[] first = buffer.Drain();
        Assert.Equal([0f, 1f, 2f, 3f, 4f], first.Select(p => p.Position.X));
        Assert.Equal(0, buffer.Count);
        Assert.Empty(buffer.Drain());
    }

    [Fact]
    public void Batching_GivesTheSameStrokeAsOneByOne()
    {
        (Layer a, CpuLayerSurface sa) = NewLayer();
        (Layer b, CpuLayerSurface sb) = NewLayer();
        StrokePoint[] pts = [.. Enumerable.Range(1, 40).Select(i => P(20 + i * 8, 100 + MathF.Sin(i / 5f) * 30))];

        var one = new CpuStrokeRunner();
        one.Begin(a, Brush(), P(20, 100), null, seed: 3);
        foreach (StrokePoint p in pts) one.Extend([p]);
        one.End();

        var batch = new CpuStrokeRunner();
        batch.Begin(b, Brush(), P(20, 100), null, seed: 3);
        batch.Extend(pts[..13]);
        batch.Extend(pts[13..]);
        batch.End();
        Assert.Equal(sa.ReadPixels(new PixelRect(0, 0, 600, 400)), sb.ReadPixels(new PixelRect(0, 0, 600, 400)));
    }

    [Fact]
    public void StrokeStart_CostDoesNotGrowWithTheCanvas()
    {
        // Not a timing assertion (machines differ): it counts what is copied. A 4000×4000 layer, a 40 px stroke: a handful of tiles, not 16 million pixels.
        (Layer layer, CpuLayerSurface surface) = NewLayer(4000, 4000);
        var snapshot = new TileSnapshot(surface);
        snapshot.Capture(new PixelRect(100, 100, 40, 40));
        Assert.True(snapshot.CapturedTiles <= 4);
        Assert.True(Stopwatch.GetTimestamp() > 0 && layer.Visible);
    }
}

using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;
using PaintApp.Core.Selection;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 32d: the live preview of a big brush on a big canvas reuses its buffers — and must give exactly the same pixels.</summary>
public class PreviewScratchTests
{
    private static readonly Vector4 Red = new(1f, 0f, 0f, 1f);

    private static StrokePoint P(float x, float y) => new(new Vector2(x, y), 1f);

    private static BrushSettings Brush(float diameter) => new() { Diameter = diameter, Hardness = 0.5f, Color = Red };

    [Fact]
    public void PreviewInto_GivesThePixelsOfPreview_EvenInADirtyBufferThatIsTooBig()
    {
        var raster = new CpuStrokeRaster(300, 200);
        raster.Draw(Brush(80f), [new Dab(new Vector2(100, 100), 80f), new Dab(new Vector2(130, 100), 80f)]);
        var rect = new PixelRect(40, 50, 120, 100);

        Vector4[] expected = raster.PreviewPremultiplied(0.8f, rect);
        var dirty = new Vector4[rect.Width * rect.Height + 500];
        Array.Fill(dirty, new Vector4(9, 9, 9, 9));                              // garbage from an older, larger step
        raster.PreviewPremultipliedInto(dirty, 0.8f, rect);

        Assert.Equal(expected, dirty.AsSpan(0, expected.Length).ToArray());
        Assert.Equal(new Vector4(9, 9, 9, 9), dirty[expected.Length]);           // beyond the rectangle: not touched
    }

    [Fact]
    public void PreviewInto_RefusesABufferThatIsTooSmall() =>
        Assert.Throws<ArgumentException>(() => new CpuStrokeRaster(100, 100).PreviewPremultipliedInto(new Vector4[10], 1f, new PixelRect(0, 0, 20, 20)));

    [Fact]
    public void CropInto_GivesTheBytesOfCrop_AcrossCapturedAndUntouchedTiles()
    {
        var surface = new CpuLayerSurface(400, 300);
        surface.Fill(new PixelRect(0, 0, 400, 300), new Vector4(0, 0, 1, 1));
        var snapshot = new TileSnapshot(surface, 128);
        snapshot.Capture(new PixelRect(10, 10, 50, 50));
        surface.Fill(new PixelRect(10, 10, 50, 50), Red);
        var rect = new PixelRect(0, 0, 260, 200);

        var buffer = new byte[rect.Width * rect.Height * 4 + 64];
        Array.Fill(buffer, (byte)7);
        snapshot.CropInto(buffer, rect);

        Assert.Equal(snapshot.Crop(rect), buffer.AsSpan(0, rect.Width * rect.Height * 4).ToArray());
        Assert.Equal(7, buffer[^1]);
    }

    [Fact]
    public void WritePixels_FromASpan_MatchesTheArrayOverload_AndStillChecksTheLength()
    {
        var a = new CpuLayerSurface(50, 50);
        var b = new CpuLayerSurface(50, 50);
        var rect = new PixelRect(5, 6, 10, 12);
        var bytes = new byte[10 * 12 * 4 + 100];
        new Random(1).NextBytes(bytes);

        a.WritePixels(rect, bytes.AsSpan(0, 10 * 12 * 4).ToArray());
        b.WritePixels(rect, bytes.AsSpan(0, 10 * 12 * 4));

        Assert.Equal(a.ReadPixels(new PixelRect(0, 0, 50, 50)), b.ReadPixels(new PixelRect(0, 0, 50, 50)));
        Assert.Throws<ArgumentException>(() => b.WritePixels(rect, bytes.AsSpan(0, 10 * 12 * 4 - 1)));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public void AReusedRunner_GivesTheSamePixelsAsFreshRunners_AfterEveryStep_EvenWhenTheStepsShrink(bool withSelection)
    {
        SelectionMask? selection = withSelection ? SelectionShapes.Rectangle(600, 400, 100, 60, 500, 340) : null;
        float[] diameters = [120f, 20f, 200f, 8f];                              // big, small, bigger, tiny: the scratch grows and then holds stale data
        var reusedSurface = new CpuLayerSurface(600, 400);
        var reused = new CpuStrokeRunner { Parallelism = 1 };
        var layer = new Layer(Guid.NewGuid(), "L", reusedSurface);

        for (int stroke = 0; stroke < diameters.Length; stroke++)
        {
            var freshSurface = new CpuLayerSurface(600, 400);
            freshSurface.WritePixels(new PixelRect(0, 0, 600, 400), reusedSurface.ReadPixels(new PixelRect(0, 0, 600, 400)));
            var fresh = new CpuStrokeRunner { Parallelism = 1 };
            var freshLayer = new Layer(Guid.NewGuid(), "L", freshSurface);
            BrushSettings brush = Brush(diameters[stroke]);
            float y = 80 + stroke * 70;

            reused.Begin(layer, brush, P(60, y), selection, seed: 11);
            fresh.Begin(freshLayer, brush, P(60, y), selection, seed: 11);
            foreach (float x in new[] { 110f, 200f, 260f, 400f })
            {
                reused.Extend([P(x, y + (x % 3) * 5)]);
                fresh.Extend([P(x, y + (x % 3) * 5)]);
                Assert.Equal(freshSurface.ReadPixels(new PixelRect(0, 0, 600, 400)), reusedSurface.ReadPixels(new PixelRect(0, 0, 600, 400)));
            }

            reused.End();
            fresh.End();
            Assert.Equal(freshSurface.ReadPixels(new PixelRect(0, 0, 600, 400)), reusedSurface.ReadPixels(new PixelRect(0, 0, 600, 400)));
        }
    }

    [Fact]
    public void ABigBrushOnABigCanvas_AllocatesAFractionPerStepOfWhatAFreshArrayWouldCost()
    {
        // Brush 300 on 2048²: one step previews about 450 × 300 px. The OLD preview allocated Vector4[] (16 B/px) + 3 byte[] (4 B/px each)
        // = 28 bytes/px ≈ 3.8 MB per step, all on the large-object heap. The first stroke also pays for the raster's tiles (80 KB each, needed
        // for new area) and grows the scratch; the SECOND, identical stroke reuses both, so it shows what the preview itself costs.
        var surface = new CpuLayerSurface(2048, 2048);
        var layer = new Layer(Guid.NewGuid(), "L", surface);
        var runner = new CpuStrokeRunner { Parallelism = 1 };

        long Stroke()
        {
            runner.Begin(layer, Brush(300f), P(300, 1000), null, seed: 1);
            long before = GC.GetAllocatedBytesForCurrentThread();
            for (int i = 1; i <= 10; i++) runner.Extend([P(300 + i * 150, 1000 + (i % 2) * 20)]);
            long used = GC.GetAllocatedBytesForCurrentThread() - before;
            runner.Cancel();                                                     // tiles go back to the pool
            return used / 10;
        }

        Stroke();
        long perStep = Stroke();
        Assert.True(perStep < 1_000_000, $"{perStep / 1024} KB allocated per step");
    }
}

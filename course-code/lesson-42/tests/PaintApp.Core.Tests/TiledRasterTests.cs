using System.Diagnostics;
using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 31: the stroke buffer lives in sparse tiles; cost follows the stroke, not the canvas — and the pixels do not change.</summary>
public class TiledRasterTests
{
    private const int W = GoldenMasterTests.W, H = GoldenMasterTests.H;

    private static ulong HashOf(CpuStrokeRaster r, float opacity = 0.9f) => GoldenMasterTests.Hash(r.ToPremultiplied(opacity));

    private static CpuStrokeRaster Draw(int tile, bool wet, int batches = 1)
    {
        var raster = new CpuStrokeRaster(W, H, tile);
        BrushSettings brush = GoldenMasterTests.Brush(wet);
        List<Dab> dabs = GoldenMasterTests.Dabs(70f, 40);
        int per = (dabs.Count + batches - 1) / batches;
        for (int i = 0; i < dabs.Count; i += per) raster.Draw(brush, dabs.GetRange(i, Math.Min(per, dabs.Count - i)));
        return raster;
    }

    [Theory]
    [InlineData(1)]
    [InlineData(7)]
    [InlineData(16)]
    [InlineData(37)]
    [InlineData(64)]
    [InlineData(128)]
    [InlineData(4096)]
    public void TileSize_DoesNotChangeASinglePixel(int tile)
    {
        Assert.Equal(15249175992384003467UL, HashOf(Draw(tile, wet: false)));
        Assert.Equal(5938794917549617424UL, HashOf(Draw(tile, wet: true)));
    }

    [Theory]
    [InlineData(2)]
    [InlineData(5)]
    [InlineData(40)]
    public void SplittingTheStrokeIntoBatches_GivesTheSameResult(int batches) =>
        Assert.Equal(15249175992384003467UL, HashOf(Draw(64, wet: false, batches)));

    [Fact]
    public void RegionResult_IsExactlyACropOfTheWholeCanvasResult_WithAndWithoutWetEdges()
    {
        foreach (bool wet in new[] { false, true })
        {
            CpuStrokeRaster r = Draw(64, wet);
            Vector4[] whole = r.ToPremultiplied(0.8f);
            foreach (PixelRect rect in new[] { new PixelRect(0, 0, W, H), new PixelRect(100, 90, 60, 40), new PixelRect(0, 0, 50, 50), new PixelRect(W - 30, H - 20, 30, 20), new PixelRect(190, 100, 1, 1), new PixelRect(-20, -20, 60, 60) })
            {
                PixelRect clipped = rect.Intersect(new PixelRect(0, 0, W, H));
                Vector4[] part = r.ToPremultiplied(0.8f, rect);
                Assert.Equal(clipped.Width * clipped.Height, part.Length);
                for (int y = 0; y < clipped.Height; y++)
                    for (int x = 0; x < clipped.Width; x++)
                        Assert.Equal(whole[(clipped.Y + y) * W + clipped.X + x], part[y * clipped.Width + x]);
            }
        }
    }

    [Fact]
    public void FilterMargin_FollowsTheEnabledFilters()
    {
        var r = new CpuStrokeRaster(100, 100);
        r.Draw(GoldenMasterTests.Brush(wet: false), [new Dab(new Vector2(50, 50), 20f)]);
        Assert.Equal(-1, r.FilterMargin);

        var brush = GoldenMasterTests.Brush(wet: true);
        r.Draw(brush, [new Dab(new Vector2(50, 50), 20f)]);
        Assert.Equal(4, r.FilterMargin);

        brush.Parameters.Set(new WholePlaneOnly { Enabled = true });
        r.Draw(brush, [new Dab(new Vector2(50, 50), 20f)]);
        Assert.Equal(int.MaxValue, r.FilterMargin);          // an old-style filter: no Margin → the whole canvas is used, the answer stays correct
    }

    /// <summary>A filter written before lesson 31: it does not declare a Margin (it is global: the result depends on the sum of the plane).</summary>
    private sealed class WholePlaneOnly : BrushParameter<WholePlaneOnly>, IStrokeAlphaFilter
    {
        public override int Order => 900;

        public override void Apply(ref DabDraft dab, in DabContext context) { }

        public void Apply(AlphaPlane plane)
        {
            float total = plane.Data.Sum();
            float k = total > 0 ? Math.Min(1f, 500f / total) : 1f;
            for (int i = 0; i < plane.Data.Length; i++) plane.Data[i] *= k;
        }
    }

    [Fact]
    public void AGlobalFilterWithoutMargin_StillGivesTheWholePlaneAnswer_InsideARegion()
    {
        var r = new CpuStrokeRaster(200, 200);
        var brush = GoldenMasterTests.Brush(wet: false);
        brush.Parameters.Set(new WholePlaneOnly { Enabled = true });
        r.Draw(brush, GoldenMasterTests.Dabs(70f, 12).Select(d => d with { Position = d.Position * 0.45f }).ToList());
        Vector4[] whole = r.ToPremultiplied(1f);
        Vector4[] part = r.ToPremultiplied(1f, new PixelRect(60, 60, 50, 50));
        for (int y = 0; y < 50; y++)
            for (int x = 0; x < 50; x++) Assert.Equal(whole[(60 + y) * 200 + 60 + x], part[y * 50 + x]);
    }

    // ───────────── memory ─────────────

    [Fact]
    public void CreatingARasterForA4096Canvas_AllocatesAlmostNothing()
    {
        long before = GC.GetAllocatedBytesForCurrentThread();
        var raster = new CpuStrokeRaster(4096, 4096);
        long used = GC.GetAllocatedBytesForCurrentThread() - before;
        Assert.True(used < 200_000, $"{used} bytes");           // the flat version needed 4096*4096*20 = 335 544 320 bytes here
        Assert.Equal(0, raster.AllocatedTiles);
        Assert.Equal(0f, raster[100, 100]);
    }

    [Fact]
    public void OneDabOf500Pixels_TouchesOnlyAboutAHundredTiles_AndClearGivesThemBack()
    {
        var raster = new CpuStrokeRaster(4096, 4096);
        var brush = new BrushSettings { Diameter = 500f, Hardness = 0.5f, Color = new Vector4(1, 0, 0, 1) };
        var dab = new Dab(new Vector2(2000.3f, 2000.7f), 500f);
        raster.Draw(brush, [dab]);

        Assert.InRange(raster.AllocatedTiles, 40, 100);          // ≈ (500/64 + 1)² … a flat canvas has 4096 tiles' worth
        Assert.True(raster[2000, 2000] > 0.9f);
        Assert.Equal(0f, raster[100, 100]);

        raster.Clear(dab.Bounds);                                 // partial edge tiles are cleared in place, not released
        Assert.True(raster.AllocatedTiles > 0);
        raster.Clear(raster.AlignToTiles(dab.Bounds));            // aligned to tiles: everything is released
        Assert.Equal(0, raster.AllocatedTiles);
        Assert.Equal(0f, raster[2000, 2000]);

        long before = GC.GetAllocatedBytesForCurrentThread();
        raster.Draw(brush, [dab]);                                // second stroke: tiles come from the pool
        long used = GC.GetAllocatedBytesForCurrentThread() - before;
        Assert.True(used < 400_000, $"{used} bytes allocated by the second dab (pooled tiles expected)");
    }

    [Fact]
    public void ClearOfAPartialTile_ClearsOnlyThatPart()
    {
        var raster = new CpuStrokeRaster(256, 256, 64);
        var brush = new BrushSettings { Diameter = 60f, Hardness = 1f, Color = new Vector4(1, 0, 0, 1) };
        raster.Draw(brush, [new Dab(new Vector2(64, 64), 60f)]);
        Assert.True(raster[50, 64] > 0.9f && raster[80, 64] > 0.9f);
        raster.Clear(new PixelRect(0, 0, 64, 128));           // left half of the dab: tiles (0,0),(0,1) completely, (1,*) not touched
        Assert.Equal(0f, raster[50, 64]);
        Assert.True(raster[80, 64] > 0.9f);
        raster.Clear(new PixelRect(70, 60, 5, 8));            // a sliver inside tile (1,0)/(1,1)
        Assert.Equal(0f, raster[72, 64]);
        Assert.True(raster[80, 64] > 0.9f);
    }

    [Fact]
    public void WholeStroke_OnA4096Canvas_WithA500PixelBrush_StaysFarBelowTheOldMemoryCost()
    {
        var surface = new CpuLayerSurface(4096, 4096);
        var layer = new Layer(Guid.NewGuid(), "L", surface);
        var runner = new CpuStrokeRunner();
        var brush = new BrushSettings { Diameter = 500f, Hardness = 0.5f, Color = new Vector4(0.1f, 0.3f, 0.9f, 1f), Opacity = 0.8f };
        brush.Parameters.Set(new WetEdges { Enabled = true, Strength = 0.6f, Radius = 4 });

        long before = GC.GetAllocatedBytesForCurrentThread();
        var clock = Stopwatch.StartNew();
        runner.Begin(layer, brush, new StrokePoint(new Vector2(800, 1000), 1f), null, seed: 9);
        for (int i = 1; i <= 8; i++) runner.Extend([new StrokePoint(new Vector2(800 + i * 250, 1000 + 400 * MathF.Sin(i * 0.7f)), 1f)]);
        StrokeOutcome outcome = runner.End();
        clock.Stop();
        long used = GC.GetAllocatedBytesForCurrentThread() - before;

        Assert.Equal(StrokeCommitStatus.Committed, outcome.Status);
        Assert.True(surface.Pixel(1500, 1200).W > 0.1f);
        Assert.Equal(0f, surface.Pixel(100, 100).W);
        // the flat version allocated ≈ 335 MB (raster) + 268 MB (ToPremultiplied) + 67 MB (alpha plane) + the wet-edges summed-area table (134 MB)
        Assert.True(used < 450_000_000, $"{used / 1_000_000} MB allocated in {clock.ElapsedMilliseconds} ms");
    }
}

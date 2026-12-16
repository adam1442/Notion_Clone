using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Display;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 33: the screen copy is updated by tiles — and must always equal a full refresh.</summary>
public class DisplayTests
{
    private static (PaintDocument Doc, Layer A, Layer B, UndoStack History) MakeDoc(int w, int h)
    {
        var tree = new LayerTree();
        var history = new UndoStack();
        var size = new CanvasSize(w, h);
        var editor = new LayerTreeEditor(tree, history, new CpuLayerSurfaceFactory(), size);
        Layer a = editor.AddLayer(name: "A");
        Layer b = editor.AddLayer(name: "B");
        history.Clear();
        return (new PaintDocument(size, tree) { ActiveNodeId = b.Id }, a, b, history);
    }

    private static byte[] Reference(PaintDocument doc)
    {
        var buffer = new byte[doc.Size.Width * doc.Size.Height * 4];
        DocumentRaster.Refresh(doc, new PixelRect(0, 0, doc.Size.Width, doc.Size.Height), buffer);
        return buffer;
    }

    /// <summary>Random but VALID premultiplied pixels (r, g, b never above alpha).</summary>
    private static byte[] RandomPremultiplied(int pixels, Random rng)
    {
        var data = new byte[pixels * 4];
        for (int i = 0; i < pixels; i++)
        {
            int a = rng.Next(256);
            data[i * 4] = (byte)rng.Next(a + 1);
            data[i * 4 + 1] = (byte)rng.Next(a + 1);
            data[i * 4 + 2] = (byte)rng.Next(a + 1);
            data[i * 4 + 3] = (byte)a;
        }

        return data;
    }

    private static void Scribble(Layer layer, PixelRect rect, Random rng) =>
        ((CpuLayerSurface)layer.Surface).WritePixels(rect, RandomPremultiplied(rect.Width * rect.Height, rng));

    // ───────────── TileGrid ─────────────

    [Fact]
    public void TileGrid_RoundsUp_AndClipsTheEdgeTiles()
    {
        var grid = new TileGrid(130, 70, 64);

        Assert.Equal((3, 2, 6), (grid.Columns, grid.Rows, grid.Count));
        Assert.Equal(new PixelRect(0, 0, 64, 64), grid.TileRect(0, 0));
        Assert.Equal(new PixelRect(128, 64, 2, 6), grid.TileRect(2, 1));
        Assert.Throws<ArgumentOutOfRangeException>(() => grid.TileRect(3, 0));
    }

    [Fact]
    public void TileGrid_TileRects_CoverTheCanvasExactlyOnce()
    {
        var grid = new TileGrid(200, 137, 32);
        long total = 0;
        for (int ty = 0; ty < grid.Rows; ty++)
            for (int tx = 0; tx < grid.Columns; tx++)
                total += (long)grid.TileRect(tx, ty).Width * grid.TileRect(tx, ty).Height;

        Assert.Equal(200L * 137, total);
    }

    [Theory]
    [InlineData(0, 0, 64, 64, 0, 0, 0, 0)]        // exactly one tile
    [InlineData(63, 63, 2, 2, 0, 0, 1, 1)]        // straddles a corner of four tiles
    [InlineData(-30, -30, 40, 40, 0, 0, 0, 0)]    // partly outside: clipped
    [InlineData(100, 10, 500, 20, 1, 0, 2, 0)]    // runs off the right edge
    public void TileGrid_Range_IsTheClippedTileSpan(int x, int y, int w, int h, int tx0, int ty0, int tx1, int ty1)
    {
        var grid = new TileGrid(130, 70, 64);

        Assert.True(grid.TryRange(new PixelRect(x, y, w, h), out int a, out int b, out int c, out int d));
        Assert.Equal((tx0, ty0, tx1, ty1), (a, b, c, d));
    }

    [Theory]
    [InlineData(500, 500, 10, 10)]
    [InlineData(-50, -50, 10, 10)]
    [InlineData(10, 10, 0, 5)]
    public void TileGrid_Range_OfNothingInsideTheCanvas_IsFalse(int x, int y, int w, int h) =>
        Assert.False(new TileGrid(130, 70, 64).TryRange(new PixelRect(x, y, w, h), out _, out _, out _, out _));

    // ───────────── DirtyTileSet ─────────────

    [Fact]
    public void Mark_CountsEveryTileOnce()
    {
        var set = new DirtyTileSet(new TileGrid(256, 256, 64));
        set.Mark(new PixelRect(10, 10, 5, 5));
        set.Mark(new PixelRect(20, 20, 5, 5));            // the same tile again
        Assert.Equal(1, set.Count);

        set.Mark(new PixelRect(60, 60, 10, 10));          // four tiles, one of them already dirty
        Assert.Equal(4, set.Count);
        Assert.True(set.IsDirty(1, 1));
        Assert.False(set.IsDirty(3, 3));
    }

    [Fact]
    public void TakeRuns_JoinsNeighboursInARow_ReturnsTileCount_AndClears()
    {
        var set = new DirtyTileSet(new TileGrid(256, 128, 64));
        foreach ((int tx, int ty) in new[] { (0, 0), (1, 0), (3, 0), (1, 1) })
            set.Mark(new PixelRect(tx * 64, ty * 64, 1, 1));

        var runs = new List<PixelRect>();
        int tiles = set.TakeRuns(runs);

        Assert.Equal(4, tiles);
        Assert.Equal([new PixelRect(0, 0, 128, 64), new PixelRect(192, 0, 64, 64), new PixelRect(64, 64, 64, 64)], runs);
        Assert.True(set.IsEmpty);
        Assert.Equal(0, set.TakeRuns(runs));
    }

    [Fact]
    public void MarkAll_AndMergeOfTwoSets_Work()
    {
        var grid = new TileGrid(192, 64, 64);
        var a = new DirtyTileSet(grid);
        var b = new DirtyTileSet(grid);
        a.Mark(new PixelRect(0, 0, 1, 1));
        b.Mark(new PixelRect(0, 0, 1, 1));
        b.Mark(new PixelRect(130, 0, 1, 1));

        a.MarkAll(b);
        Assert.Equal(2, a.Count);                         // the shared tile is not counted twice
        a.MarkAll();
        Assert.Equal(3, a.Count);
        Assert.Throws<ArgumentException>(() => a.MarkAll(new DirtyTileSet(new TileGrid(64, 64, 64))));
    }

    // ───────────── DisplayCompositor ─────────────

    [Fact]
    public void FirstFlush_ComputesTheWholeCanvas_AndEqualsAFullRefresh()
    {
        (PaintDocument doc, Layer a, _, _) = MakeDoc(150, 90);
        Scribble(a, new PixelRect(0, 0, 150, 90), new Random(1));
        var display = new DisplayCompositor(doc, 64);

        FlushStats stats = display.Flush();

        Assert.Equal(150L * 90, stats.Pixels);
        Assert.Equal(display.Grid.Count, stats.Tiles);
        Assert.Equal(Reference(doc), display.Bgra);
        Assert.False(display.HasDirty);
    }

    [Fact]
    public void FlushWithNothingDirty_DoesNothing_AndNeverUploads()
    {
        (PaintDocument doc, _, _, _) = MakeDoc(100, 100);
        var display = new DisplayCompositor(doc);
        display.Flush();

        int uploads = 0;
        FlushStats stats = display.Flush(_ => uploads++);

        Assert.Equal(FlushStats.None, stats);
        Assert.Equal(0, uploads);
    }

    [Fact]
    public void AfterManyRandomPatches_TheTiledPictureEqualsAFullRefresh()
    {
        (PaintDocument doc, Layer a, Layer b, _) = MakeDoc(300, 200);
        var display = new DisplayCompositor(doc, 64);
        display.Flush();
        var rng = new Random(77);

        for (int frame = 0; frame < 25; frame++)
        {
            for (int k = 0; k < rng.Next(1, 5); k++)
            {
                int w = rng.Next(1, 90), h = rng.Next(1, 90);
                var rect = new PixelRect(rng.Next(0, 300 - w), rng.Next(0, 200 - h), w, h);
                Scribble(rng.Next(2) == 0 ? a : b, rect, rng);
                display.Invalidate(rect);
            }

            display.Flush();
            Assert.Equal(Reference(doc), display.Bgra);
        }
    }

    [Fact]
    public void AChangeThatIsNotInvalidated_IsNotShown_UntilItIs()
    {
        (PaintDocument doc, Layer a, _, _) = MakeDoc(128, 128);
        var display = new DisplayCompositor(doc, 64);
        display.Flush();

        var rect = new PixelRect(70, 70, 10, 10);
        Scribble(a, rect, new Random(3));
        display.Flush();
        Assert.NotEqual(Reference(doc), display.Bgra);    // the stale-tile bug, on purpose

        display.Invalidate(rect);
        display.Flush();
        Assert.Equal(Reference(doc), display.Bgra);
    }

    [Fact]
    public void ADiagonalOfSmallChanges_CostsAFractionOfItsBoundingBox()
    {
        (PaintDocument doc, _, _, _) = MakeDoc(1024, 1024);
        var display = new DisplayCompositor(doc, 64);
        display.Flush();

        for (int i = 0; i < 40; i++) display.Invalidate(new PixelRect(i * 25, i * 25, 20, 20));
        FlushStats stats = display.Flush();

        long boundingBox = 1004L * 1004;
        Assert.Equal((long)stats.Tiles * 64 * 64, stats.Pixels);       // every tile is whole here (1024 is a multiple of 64)
        Assert.True(stats.Pixels < boundingBox / 4, $"{stats.Pixels} px is not far below the bounding box {boundingBox}");
        Assert.True(stats.Runs <= stats.Tiles);
    }

    [Fact]
    public void Upload_GetsEveryRun_InsideTheCanvas_AndTheirAreaIsThePixelCount()
    {
        (PaintDocument doc, _, _, _) = MakeDoc(200, 130);
        var display = new DisplayCompositor(doc, 64);
        display.Flush();
        display.Invalidate(new PixelRect(5, 5, 150, 20));
        display.Invalidate(new PixelRect(190, 120, 50, 50));

        var seen = new List<PixelRect>();
        FlushStats stats = display.Flush(seen.Add);

        Assert.Equal(stats.Runs, seen.Count);
        Assert.All(seen, r => Assert.Equal(r, r.Intersect(new PixelRect(0, 0, 200, 130))));
        Assert.Equal(stats.Pixels, seen.Sum(r => (long)r.Width * r.Height));
    }

    [Fact]
    public void UndoRedo_LastChangeRectangle_IsEnoughToRefreshTheScreen()
    {
        (PaintDocument doc, Layer a, _, UndoStack history) = MakeDoc(200, 200);
        var surface = (CpuLayerSurface)a.Surface;
        var display = new DisplayCompositor(doc, 64);
        display.Flush();

        var rect = new PixelRect(30, 40, 80, 50);
        byte[] before = surface.ReadPixels(rect);
        byte[] after = RandomPremultiplied(rect.Width * rect.Height, new Random(5));
        surface.WritePixels(rect, after);
        history.Push(new PixelPatchCommand("Patch", surface, rect, before, after));
        display.Invalidate(history.LastChange!.Value);
        display.Flush();
        Assert.Equal(Reference(doc), display.Bgra);

        history.Undo();
        display.Invalidate(history.LastChange!.Value);
        display.Flush();
        Assert.Equal(Reference(doc), display.Bgra);
    }

    // ───────────── the runner's DabTouched event ─────────────

    private static StrokePoint P(float x, float y) => new(new Vector2(x, y), 0.8f);

    private static BrushSettings BrushFor(string kind)
    {
        var brush = new BrushSettings { Diameter = 18f, Hardness = 0.5f, Spacing = 0.2f, Color = new Vector4(0.9f, 0.2f, 0.1f, 1f) };
        if (kind == "scatter")
        {
            var s = brush.Get<Scattering>();
            s.Enabled = true;
            s.Scatter = 3f;
            s.Count = 3;
        }
        else if (kind == "wet")
        {
            brush.Opacity = 0.7f;
            brush.Get<WetEdges>().Enabled = true;
        }

        return brush;
    }

    [Theory]
    [InlineData("plain", MirrorPreset.Off)]
    [InlineData("scatter", MirrorPreset.Quad)]
    [InlineData("wet", MirrorPreset.Mandala8)]
    public void EveryPixelAStrokeChanges_LiesInATileThatDabTouchedMarked(string kind, MirrorPreset mirror)
    {
        (PaintDocument doc, _, Layer b, _) = MakeDoc(256, 256);
        var surface = (CpuLayerSurface)b.Surface;
        var tiles = new DirtyTileSet(new TileGrid(256, 256, 64));
        var runner = new CpuStrokeRunner();
        MirrorSetup.Apply(runner.Assist, mirror, 256, 256);
        runner.DabTouched += r =>
        {
            Assert.Equal(r, r.Intersect(new PixelRect(0, 0, 256, 256)));      // always clipped to the canvas
            tiles.Mark(r);
        };
        var all = new PixelRect(0, 0, 256, 256);
        byte[] before = surface.ReadPixels(all);

        runner.Begin(b, BrushFor(kind), P(30, 40), null, seed: 9);
        runner.Extend([P(60, 70), P(90, 60), P(120, 110)]);
        StrokeOutcome outcome = runner.End();
        Assert.Equal(StrokeCommitStatus.Committed, outcome.Status);

        byte[] after = surface.ReadPixels(all);
        int changed = 0;
        for (int i = 0; i < after.Length; i += 4)
        {
            if (before.AsSpan(i, 4).SequenceEqual(after.AsSpan(i, 4))) continue;
            changed++;
            int p = i / 4;
            Assert.True(tiles.IsDirty(p % 256 / 64, p / 256 / 64), $"pixel {p % 256},{p / 256} changed in an unmarked tile");
        }

        Assert.True(changed > 100);
    }

    [Fact]
    public void MirroredStroke_MarksFarFewerTilesThanItsUnionRectangle()
    {
        (_, _, Layer b, _) = MakeDoc(512, 512);
        var tiles = new DirtyTileSet(new TileGrid(512, 512, 64));
        var runner = new CpuStrokeRunner();
        MirrorSetup.Apply(runner.Assist, MirrorPreset.Quad, 512, 512);
        runner.DabTouched += tiles.Mark;
        var brush = new BrushSettings { Diameter = 12f, Hardness = 1f };

        runner.Begin(b, brush, P(40, 40), null, seed: 1);
        runner.Extend([P(60, 55), P(80, 70)]);
        PixelRect union = runner.Dirty;
        runner.End();

        Assert.True(union.Width > 400 && union.Height > 400);           // four copies at four corners: the union is nearly the canvas
        Assert.True(tiles.Count < 64 / 3, $"{tiles.Count} tiles of 64");
    }

    [Fact]
    public void CancelledStroke_LeavesNoStaleTile()
    {
        (PaintDocument doc, _, Layer b, _) = MakeDoc(200, 200);
        var display = new DisplayCompositor(doc, 64);
        display.Flush();
        var strokeTiles = new DirtyTileSet(display.Grid);
        var runner = new CpuStrokeRunner();
        runner.DabTouched += r => { display.Invalidate(r); strokeTiles.Mark(r); };

        runner.Begin(b, BrushFor("plain"), P(20, 20), null, seed: 2);
        runner.Extend([P(80, 90), P(150, 120)]);
        display.Flush();                                  // the preview was shown
        runner.Cancel();
        display.Invalidate(strokeTiles);                  // what the window does on Esc
        display.Flush();

        Assert.Equal(Reference(doc), display.Bgra);
    }
}

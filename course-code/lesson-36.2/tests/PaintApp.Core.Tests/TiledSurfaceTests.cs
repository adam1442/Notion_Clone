using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Artboards;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>
/// Lesson 35: <see cref="TiledSurface"/> must be indistinguishable from the dense <see cref="CpuLayerSurface"/> (golden master),
/// and it must really be sparse (memory ∝ painted area, not canvas area).
/// </summary>
public class TiledSurfaceTests
{
    private const int W = 300;
    private const int H = 200;

    /// <summary>Random but VALID premultiplied pixels; about a third of the pixels are fully transparent so tiles can become empty.</summary>
    private static byte[] RandomPremultiplied(int pixels, Random rng)
    {
        var data = new byte[pixels * 4];
        for (int i = 0; i < pixels; i++)
        {
            if (rng.Next(3) == 0) continue;
            int a = rng.Next(1, 256);
            data[i * 4] = (byte)rng.Next(a + 1);
            data[i * 4 + 1] = (byte)rng.Next(a + 1);
            data[i * 4 + 2] = (byte)rng.Next(a + 1);
            data[i * 4 + 3] = (byte)a;
        }

        return data;
    }

    private static PixelRect RandomRect(Random rng, int width, int height, int maxSide = 120)
    {
        int x = rng.Next(width);
        int y = rng.Next(height);
        return new PixelRect(x, y, rng.Next(1, Math.Min(maxSide, width - x) + 1), rng.Next(1, Math.Min(maxSide, height - y) + 1));
    }

    private static byte[] ReadAll(ILayerSurface s) => s.ReadPixels(new PixelRect(0, 0, s.Width, s.Height));

    // ───────────── golden master: same operations ⇒ same bytes ─────────────

    [Theory]
    [InlineData(16, 1)]
    [InlineData(32, 2)]
    [InlineData(128, 3)]
    [InlineData(128, 4)]
    public void RandomOperations_GiveTheSameBytesAsTheDenseSurface(int tileSize, int seed)
    {
        var dense = new CpuLayerSurface(W, H);
        var tiled = new TiledSurface(W, H, tileSize);
        var rng = new Random(seed);

        for (int step = 0; step < 300; step++)
        {
            PixelRect r = RandomRect(rng, W, H);
            switch (rng.Next(5))
            {
                case 0:
                {
                    byte[] data = RandomPremultiplied(r.Width * r.Height, rng);
                    dense.WritePixels(r, data);
                    tiled.WritePixels(r, data);
                    break;
                }
                case 1:
                {
                    var zeros = new byte[r.Width * r.Height * 4];
                    dense.WritePixels(r, zeros);
                    tiled.WritePixels(r, zeros);
                    break;
                }
                case 2:
                {
                    var color = new Vector4(rng.NextSingle(), rng.NextSingle(), rng.NextSingle(), rng.NextSingle());
                    dense.SetPixel(r.X, r.Y, color);
                    tiled.SetPixel(r.X, r.Y, color);
                    break;
                }
                case 3:
                {
                    Vector4 color = rng.Next(4) == 0 ? Vector4.Zero : new Vector4(rng.NextSingle(), rng.NextSingle(), rng.NextSingle(), rng.NextSingle());
                    var bigger = new PixelRect(r.X - 5, r.Y - 5, r.Width + 40, r.Height + 40);   // also reaches outside: both must clip
                    dense.Fill(bigger, color);
                    tiled.Fill(bigger, color);
                    break;
                }
                default:
                    tiled.Trim();
                    break;
            }

            if (step % 20 == 19)
            {
                Assert.Equal(ReadAll(dense), ReadAll(tiled));
                PixelRect q = RandomRect(rng, W, H);
                Assert.Equal(dense.ReadPixels(q), tiled.ReadPixels(q));
                for (int i = 0; i < 20; i++)
                {
                    int x = rng.Next(W), y = rng.Next(H);
                    Assert.Equal(dense.Pixel(x, y), tiled.Pixel(x, y));
                }
            }
        }

        Assert.Equal(ReadAll(dense), ReadAll(tiled));
    }

    [Fact]
    public void NonMultipleSize_RightAndBottomEdgeTilesWork()
    {
        var dense = new CpuLayerSurface(130, 70);
        var tiled = new TiledSurface(130, 70, 64);
        byte[] data = RandomPremultiplied(130 * 70, new Random(9));
        var all = new PixelRect(0, 0, 130, 70);
        dense.WritePixels(all, data);
        tiled.WritePixels(all, data);

        Assert.Equal(ReadAll(dense), ReadAll(tiled));
        Assert.Equal(dense.Pixel(129, 69), tiled.Pixel(129, 69));
        Assert.Equal(3 * 2, tiled.TileColumns * tiled.TileRows);
    }

    // ───────────── sparse behaviour ─────────────

    [Fact]
    public void FreshSurface_OwnsNoTiles_AndReadsTransparent()
    {
        var s = new TiledSurface(W, H);
        Assert.Equal(0, s.AllocatedTiles);
        Assert.Equal(0L, s.ResidentBytes);
        Assert.All(ReadAll(s), b => Assert.Equal(0, b));
        Assert.Equal(Vector4.Zero, s.Pixel(5, 5));
        Assert.Equal(0, s.AllocatedTiles);                     // reading never allocates
    }

    [Fact]
    public void WritingTransparentPixels_AllocatesNothing()
    {
        var s = new TiledSurface(W, H);
        s.WritePixels(new PixelRect(10, 10, 200, 150), new byte[200 * 150 * 4]);
        s.SetPixel(3, 3, Vector4.Zero);
        s.Fill(new PixelRect(0, 0, W, H), new Vector4(1, 1, 1, 0));
        Assert.Equal(0, s.AllocatedTiles);
    }

    [Fact]
    public void OnePixel_AllocatesOneTile_AndAWriteOnABorderAllocatesFour()
    {
        var s = new TiledSurface(W, H, 128);
        s.SetPixel(5, 5, new Vector4(1, 0, 0, 1));
        Assert.Equal(1, s.AllocatedTiles);
        Assert.Equal(128L * 128 * 4, s.ResidentBytes);
        Assert.True(s.IsTileAllocated(0, 0));
        Assert.False(s.IsTileAllocated(1, 0));

        var other = new TiledSurface(W, H, 128);
        var patch = new byte[4 * 4 * 4];
        Array.Fill(patch, (byte)255);
        other.WritePixels(new PixelRect(126, 126, 4, 4), patch);   // the corner where four tiles meet
        Assert.Equal(4, other.AllocatedTiles);
    }

    [Fact]
    public void WritingZerosOverEverything_ReleasesTheTile_AndTrimReleasesAfterSetPixel()
    {
        var s = new TiledSurface(W, H, 64);
        var area = new PixelRect(10, 10, 100, 100);
        s.WritePixels(area, RandomPremultiplied(100 * 100, new Random(5)).Select(b => (byte)(b | 1)).ToArray());
        Assert.True(s.AllocatedTiles > 0);

        s.WritePixels(new PixelRect(0, 0, W, H), new byte[W * H * 4]);
        Assert.Equal(0, s.AllocatedTiles);

        s.SetPixel(1, 1, new Vector4(1, 1, 1, 1));
        s.SetPixel(1, 1, Vector4.Zero);                          // SetPixel keeps the tile …
        Assert.Equal(1, s.AllocatedTiles);
        Assert.Equal(1, s.Trim());                               // … Trim gives it back
        Assert.Equal(0, s.AllocatedTiles);
    }

    [Fact]
    public void AllocatedTileRects_AreClippedToTheSurface()
    {
        var s = new TiledSurface(130, 70, 64);
        s.SetPixel(129, 69, new Vector4(1, 1, 1, 1));            // bottom-right tile (2, 1)
        s.SetPixel(0, 0, new Vector4(1, 1, 1, 1));
        PixelRect[] rects = [.. s.AllocatedTileRects()];
        Assert.Equal([new PixelRect(0, 0, 64, 64), new PixelRect(128, 64, 2, 6)], rects);
    }

    [Fact]
    public void SixteenKCanvas_CostsAlmostNothing_UntilYouPaint()
    {
        Assert.Equal(1L << 30, 16384L * 16384 * 4);              // the dense array would be exactly 1 GiB

        long before = GC.GetAllocatedBytesForCurrentThread();
        var s = new TiledSurface(16384, 16384);
        long created = GC.GetAllocatedBytesForCurrentThread() - before;
        Assert.True(created < 1_000_000, $"constructor allocated {created} bytes");   // only the 16 384-slot index (≈ 128 KB)

        var area = new PixelRect(8000, 8000, 500, 500);
        byte[] data = RandomPremultiplied(500 * 500, new Random(77)).Select(b => (byte)(b | 1)).ToArray();
        s.WritePixels(area, data);
        Assert.Equal(25, s.AllocatedTiles);                      // x: tiles 62..66, y: tiles 62..66
        Assert.Equal(25L * 65536, s.ResidentBytes);
        Assert.Equal(data, s.ReadPixels(area));
    }

    // ───────────── contract: same exceptions on bad input ─────────────

    [Fact]
    public void BadArguments_Throw()
    {
        var s = new TiledSurface(W, H);
        Assert.Throws<ArgumentOutOfRangeException>(() => new TiledSurface(0, 10));
        Assert.Throws<ArgumentOutOfRangeException>(() => new TiledSurface(10, 10, 100));    // not a power of two
        Assert.Throws<ArgumentOutOfRangeException>(() => new TiledSurface(10, 10, 8));      // too small
        Assert.Throws<ArgumentOutOfRangeException>(() => new TiledSurface(1 << 20, 1 << 20, 16));   // too many tiles
        Assert.Throws<ArgumentOutOfRangeException>(() => s.ReadPixels(new PixelRect(0, 0, W + 1, 1)));
        Assert.Throws<ArgumentOutOfRangeException>(() => s.ReadPixels(PixelRect.Empty));
        Assert.Throws<ArgumentOutOfRangeException>(() => s.WritePixels(new PixelRect(-1, 0, 2, 2), new byte[16]));
        Assert.Throws<ArgumentException>(() => s.WritePixels(new PixelRect(0, 0, 2, 2), new byte[15]));
        Assert.Throws<ArgumentOutOfRangeException>(() => s.Pixel(W, 0));
        Assert.Throws<ArgumentOutOfRangeException>(() => s.SetPixel(0, -1, Vector4.One));
    }

    // ───────────── the rest of the engine runs on it, unchanged ─────────────

    private static BrushSettings BrushFor(string kind)
    {
        var brush = new BrushSettings { Diameter = 20f, Hardness = 0.5f, Spacing = 0.2f, Color = new Vector4(0.1f, 0.4f, 0.9f, 1f) };
        if (kind == "scatter")
        {
            var sc = brush.Get<Scattering>();
            sc.Enabled = true;
            sc.Scatter = 2.5f;
            sc.Count = 3;
        }
        else if (kind == "wet")
        {
            brush.Opacity = 0.7f;
            brush.Get<WetEdges>().Enabled = true;
        }

        return brush;
    }

    private static StrokePoint[] Path(int count) =>
        [.. Enumerable.Range(0, count).Select(i => new StrokePoint(new Vector2(20 + i * 6f, 100f + 60f * MathF.Sin(i * 0.25f)), 0.3f + 0.7f * (i % 7) / 6f))];

    private static (byte[] Pixels, StrokeOutcome Outcome) Stroke(ILayerSurface surface, string kind)
    {
        var layer = new Layer(Guid.NewGuid(), "L", surface);
        StrokePoint[] points = Path(40);
        var runner = new CpuStrokeRunner();
        runner.Begin(layer, BrushFor(kind), points[0], null, seed: 5);
        runner.Extend(points[1..]);
        StrokeOutcome outcome = runner.End();
        return (ReadAll(surface), outcome);
    }

    [Theory]
    [InlineData("plain")]
    [InlineData("scatter")]
    [InlineData("wet")]
    public void Stroke_OnTiledSurface_IsBitIdenticalToDense(string kind)
    {
        (byte[] expected, _) = Stroke(new CpuLayerSurface(W, H), kind);
        (byte[] actual, StrokeOutcome outcome) = Stroke(new TiledSurface(W, H), kind);
        Assert.Equal(StrokeCommitStatus.Committed, outcome.Status);
        Assert.Contains(expected, b => b != 0);                 // the stroke really painted
        Assert.Equal(expected, actual);
    }

    [Fact]
    public void Stroke_ThenUndo_ReturnsToZeroTiles_AndRedoRestores()
    {
        var tiled = new TiledSurface(W, H);
        (byte[] painted, StrokeOutcome outcome) = Stroke(tiled, "plain");
        Assert.True(tiled.AllocatedTiles > 0);
        Assert.True(tiled.AllocatedTiles < tiled.TileColumns * tiled.TileRows);   // the stroke does not touch every tile

        outcome.Command!.Undo();
        Assert.Equal(0, tiled.AllocatedTiles);                  // the layer was empty before, so nothing stays allocated
        outcome.Command.Redo();
        Assert.Equal(painted, ReadAll(tiled));
    }

    [Fact]
    public void Cancel_RestoresTheTiledSurface()
    {
        var tiled = new TiledSurface(W, H);
        var layer = new Layer(Guid.NewGuid(), "L", tiled);
        StrokePoint[] points = Path(30);
        var runner = new CpuStrokeRunner();
        runner.Begin(layer, BrushFor("plain"), points[0], null, seed: 5);
        runner.Extend(points[1..]);
        Assert.True(tiled.AllocatedTiles > 0);
        runner.Cancel();
        Assert.All(ReadAll(tiled), b => Assert.Equal(0, b));
        Assert.Equal(0, tiled.AllocatedTiles);
    }

    [Fact]
    public void TileSnapshot_WorksOnATiledSurface()
    {
        var tiled = new TiledSurface(W, H);
        var original = new PixelRect(30, 30, 100, 100);
        tiled.WritePixels(original, RandomPremultiplied(100 * 100, new Random(2)));
        byte[] before = ReadAll(tiled);

        var snapshot = new TileSnapshot(tiled, 64);
        var region = new PixelRect(40, 40, 90, 90);
        snapshot.Capture(region);
        tiled.Fill(region, new Vector4(1, 0, 0, 1));
        Assert.NotEqual(before, ReadAll(tiled));
        Assert.Equal(tiled.ReadPixels(new PixelRect(0, 0, 10, 10)), snapshot.Crop(new PixelRect(0, 0, 10, 10)));   // never touched

        var restored = new CpuLayerSurface(W, H);
        restored.WritePixels(original, RandomPremultiplied(100 * 100, new Random(2)));
        Assert.Equal(restored.ReadPixels(region), snapshot.Crop(region));
    }

    [Fact]
    public void LayerTree_Composite_IsIdenticalForDenseAndTiled()
    {
        byte[] Composite(ILayerSurfaceFactory factory)
        {
            var tree = new LayerTree();
            var history = new UndoStack();
            var size = new CanvasSize(W, H);
            var editor = new LayerTreeEditor(tree, history, factory, size);
            var rng = new Random(11);
            for (int i = 0; i < 3; i++)
            {
                Layer layer = editor.AddLayer(name: $"L{i}");
                layer.Opacity = 0.5f + 0.2f * i;
                PixelRect r = new(rng.Next(0, 100), rng.Next(0, 60), 150, 120);
                layer.Surface.WritePixels(r, RandomPremultiplied(r.Width * r.Height, rng));
            }

            return TreeCompositor.ToRgba(tree.Root, new PixelRect(0, 0, W, H), new Vector3(1f, 1f, 1f));
        }

        Assert.Equal(Composite(new CpuLayerSurfaceFactory()), Composite(new TiledSurfaceFactory(64)));
    }

    [Fact]
    public async Task SaveAndOpen_RoundTrip_KeepsTheTiledSurface()
    {
        string dir = Path_NewTempDir();
        try
        {
            var size = new CanvasSize(W, H);
            DocumentSession session = DocumentSession.New(size, new TiledSurfaceFactory());
            var layer = (Layer)session.Document.Tree.Root.Children[0];
            var area = new PixelRect(40, 20, 120, 90);
            layer.Surface.WritePixels(area, RandomPremultiplied(120 * 90, new Random(4)));
            session.Dirty.MarkDirty();

            string path = System.IO.Path.Combine(dir, "t.paintdoc");
            await session.SaveAsync(path, SurfaceRowOrder.TopFirst);

            (DocumentSession reopened, IReadOnlyList<string> warnings) = DocumentSession.Open(path, new TiledSurfaceFactory());
            Assert.Empty(warnings);
            var back = (Layer)reopened.Document.Tree.Root.Children[0];
            var surface = Assert.IsType<TiledSurface>(back.Surface);
            Assert.Equal(ReadAll(layer.Surface), ReadAll(back.Surface));
            Assert.True(surface.AllocatedTiles < surface.TileColumns * surface.TileRows);   // empty tiles stay empty after loading
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    private static string Path_NewTempDir()
    {
        string dir = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "tiled-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        return dir;
    }

    [Fact]
    public void NewDocument_WithATiledFactory_FillsTheBackground()
    {
        var spec = new NewDocumentSpec("Doc", 200, 100, 72, ArtboardBackground.White, WithArtboard: false);
        DocumentSession session = DocumentFactory.Create(spec, new TiledSurfaceFactory());
        var layer = (Layer)session.Document.Tree.Root.Children[0];
        var surface = Assert.IsType<TiledSurface>(layer.Surface);
        Assert.Equal(new Vector4(1, 1, 1, 1), surface.Pixel(199, 99));
        Assert.Equal(2 * 1, surface.AllocatedTiles);              // 200×100 with 128-px tiles: two tiles across, one down
    }

    // ───────────── choosing the surface ─────────────

    [Theory]
    [InlineData(null, "tiled")]
    [InlineData("", "tiled")]
    [InlineData("  TILED ", "tiled")]
    [InlineData("cpu", "cpu")]
    [InlineData("Dense", "cpu")]
    public void FromName_MapsNames(string? name, string expected)
    {
        ILayerSurfaceFactory factory = SurfaceFactories.FromName(name);
        Assert.Equal(expected, SurfaceFactories.NameOf(factory));
        Assert.Equal(expected, SurfaceFactories.NameOf(factory.Create(10, 10)));
    }

    [Fact]
    public void FromName_RejectsUnknown_ButTheEnvironmentFallsBackToTiled()
    {
        Assert.Throws<ArgumentException>(() => SurfaceFactories.FromName("gpu"));
        Assert.False(SurfaceFactories.TryFromName("gpu", out ILayerSurfaceFactory? none));
        Assert.Null(none);

        string? old = Environment.GetEnvironmentVariable(SurfaceFactories.EnvironmentVariable);
        try
        {
            Environment.SetEnvironmentVariable(SurfaceFactories.EnvironmentVariable, "typo");
            Assert.Equal("tiled", SurfaceFactories.NameOf(SurfaceFactories.FromEnvironment()));
            Environment.SetEnvironmentVariable(SurfaceFactories.EnvironmentVariable, "cpu");
            Assert.Equal("cpu", SurfaceFactories.NameOf(SurfaceFactories.FromEnvironment()));
        }
        finally { Environment.SetEnvironmentVariable(SurfaceFactories.EnvironmentVariable, old); }
    }
}

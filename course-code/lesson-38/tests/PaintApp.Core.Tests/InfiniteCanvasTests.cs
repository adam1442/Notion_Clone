using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Export;
using PaintApp.Core.Geometry;
using PaintApp.Core.Infinite;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 36: the infinite plane, its finite window, the camera, strokes at negative coordinates, undo, export and the CPU renderer.</summary>
public class InfiniteCanvasTests
{
    private static BrushSettings Brush() =>
        new() { Diameter = 20f, Hardness = 0.5f, Spacing = 0.2f, Color = new Vector4(0.1f, 0.4f, 0.9f, 1f) };

    private static StrokePoint[] Path(Vector2 origin, int count) =>
        [.. Enumerable.Range(0, count).Select(i => new StrokePoint(origin + new Vector2(i * 6f, 60f * MathF.Sin(i * 0.25f)), 0.3f + 0.7f * (i % 7) / 6f))];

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

    private static void Stroke(InfiniteCanvas canvas, StrokePoint[] points, Vector2 viewport, ulong seed = 5)
    {
        Assert.Equal(StrokeCommitStatus.Committed, canvas.BeginStroke(Brush(), points[0], viewport, seed));
        canvas.ExtendStroke(points.Skip(1));
        Assert.Equal(StrokeCommitStatus.Committed, canvas.EndStroke().Status);
    }

    // ---------- InfiniteSurface ----------

    [Fact]
    public void ANewSurfaceIsEmpty()
    {
        var s = new InfiniteSurface();
        Assert.Equal(0, s.AllocatedTiles);
        Assert.True(s.ContentBounds().IsEmpty);
        Assert.Equal(Vector4.Zero, s.Pixel(-5000, 7000));
    }

    [Fact]
    public void NegativeCoordinatesRoundTrip()
    {
        var s = new InfiniteSurface();
        var rect = new PixelRect(-70, -33, 200, 90);
        byte[] data = RandomPremultiplied(rect.Width * rect.Height, new Random(1));
        s.WritePixels(rect, data);
        Assert.Equal(data, s.ReadPixels(rect));
    }

    [Fact]
    public void TileCoordinatesRoundDownSoThePixelLeftOfTheOriginIsInTileMinusOne()
    {
        var s = new InfiniteSurface();
        s.SetPixel(-1, -1, new Vector4(1, 1, 1, 1));
        Assert.True(s.IsTileAllocated(-1, -1));
        Assert.False(s.IsTileAllocated(0, 0));
        Assert.Equal(1, s.AllocatedTiles);
        Assert.Equal(new PixelRect(-128, -128, 128, 128), s.TileRect(-1, -1));
    }

    [Fact]
    public void GoldenMaster_RandomWritesEqualTheDenseSurfaceShiftedByTheOrigin()
    {
        const int Half = 200;
        var infinite = new InfiniteSurface();
        var dense = new CpuLayerSurface(2 * Half, 2 * Half);
        var rng = new Random(42);
        for (int n = 0; n < 60; n++)
        {
            var rect = new PixelRect(rng.Next(-Half, Half - 1), rng.Next(-Half, Half - 1), 0, 0);
            rect = rect with { Width = rng.Next(1, Math.Min(90, Half - rect.X)), Height = rng.Next(1, Math.Min(90, Half - rect.Y)) };
            byte[] data = RandomPremultiplied(rect.Width * rect.Height, rng);
            infinite.WritePixels(rect, data);
            dense.WritePixels(new PixelRect(rect.X + Half, rect.Y + Half, rect.Width, rect.Height), data);
        }

        Assert.Equal(dense.ReadPixels(new PixelRect(0, 0, 2 * Half, 2 * Half)), infinite.ReadPixels(new PixelRect(-Half, -Half, 2 * Half, 2 * Half)));
    }

    [Fact]
    public void FarAwayPaintAllocatesOnlyTheTilesItTouches()
    {
        var s = new InfiniteSurface();
        s.SetPixel(1_000_000, -1_000_000, new Vector4(0, 0, 0, 1));
        Assert.Equal(1, s.AllocatedTiles);
        Assert.Equal(128L * 128 * 4, s.ResidentBytes);
        Assert.Equal(new PixelRect(1_000_000, -1_000_000, 1, 1), s.ContentBounds());
    }

    [Fact]
    public void WritingZerosReleasesTheTileAndNeverAllocatesOne()
    {
        var s = new InfiniteSurface();
        var rect = new PixelRect(-10, -10, 20, 20);
        s.WritePixels(rect, new byte[20 * 20 * 4]);
        Assert.Equal(0, s.AllocatedTiles);

        s.SetPixel(3, 3, new Vector4(1, 0, 0, 1));
        Assert.Equal(1, s.AllocatedTiles);
        s.WritePixels(rect, new byte[20 * 20 * 4]);
        Assert.Equal(0, s.AllocatedTiles);
    }

    [Fact]
    public void AddressesOutsideTheLimitsAreRejected()
    {
        var s = new InfiniteSurface();
        int m = InfiniteSurface.MaxCoordinate;
        Assert.Throws<ArgumentOutOfRangeException>(() => s.Pixel(m, 0));
        Assert.Throws<ArgumentOutOfRangeException>(() => s.Pixel(0, -m - 1));
        Assert.Throws<ArgumentOutOfRangeException>(() => s.ReadPixels(new PixelRect(m - 1, 0, 2, 1)));
        Assert.Throws<ArgumentOutOfRangeException>(() => s.ReadPixels(new PixelRect(0, 0, -1, 4)));
        s.SetPixel(m - 1, -m, new Vector4(1, 1, 1, 1));       // the extreme corners are legal
        Assert.Equal(new Vector4(1, 1, 1, 1), s.Pixel(m - 1, -m));
    }

    [Fact]
    public void AWriteWithTheWrongLengthIsRejected() =>
        Assert.Throws<ArgumentException>(() => new InfiniteSurface().WritePixels(new PixelRect(0, 0, 2, 2), new byte[15]));

    [Fact]
    public void FillPremultipliesAndCoversNegativeCoordinates()
    {
        var s = new InfiniteSurface();
        s.Fill(new PixelRect(-3, -3, 6, 6), new Vector4(1f, 0f, 0f, 0.5f));
        Vector4 p = s.Pixel(-1, -1);
        Assert.Equal(128 / 255f, p.X, 4);
        Assert.Equal(0f, p.Y);
        Assert.Equal(128 / 255f, p.W, 4);
        Assert.Equal(Vector4.Zero, s.Pixel(3, 3));
    }

    [Fact]
    public void ContentBoundsIsExactAcrossTilesAndSigns()
    {
        var s = new InfiniteSurface();
        s.SetPixel(-300, 50, new Vector4(0, 0, 0, 1));
        s.SetPixel(700, -90, new Vector4(0, 0, 0, 1));
        Assert.Equal(new PixelRect(-300, -90, 1001, 141), s.ContentBounds());
    }

    [Fact]
    public void AllocatedTileRectsComeInRowOrder()
    {
        var s = new InfiniteSurface();
        s.SetPixel(130, -1, new Vector4(0, 0, 0, 1));
        s.SetPixel(-1, 0, new Vector4(0, 0, 0, 1));
        s.SetPixel(0, -1, new Vector4(0, 0, 0, 1));
        Assert.Equal([new PixelRect(0, -128, 128, 128), new PixelRect(128, -128, 128, 128), new PixelRect(-128, 0, 128, 128)], s.AllocatedTileRects());
    }

    // ---------- WindowSurface ----------

    [Fact]
    public void AWindowMapsLocalToWorld()
    {
        var s = new InfiniteSurface();
        WindowSurface w = s.Window(new PixelRect(-10, -20, 30, 40));
        w.SetPixel(0, 0, new Vector4(0, 1, 0, 1));
        Assert.Equal(new Vector4(0, 1, 0, 1), s.Pixel(-10, -20));
        Assert.Equal(new Vector4(0, 1, 0, 1), w.Pixel(0, 0));
        Assert.Equal(new PixelRect(5, 5, 2, 2), w.ToWorld(new PixelRect(15, 25, 2, 2)));
        Assert.Equal(new PixelRect(15, 25, 2, 2), w.ToLocal(new PixelRect(5, 5, 2, 2)));
    }

    [Fact]
    public void AWindowRefusesEmptyHugeAndOutsideRequests()
    {
        var s = new InfiniteSurface();
        Assert.Throws<ArgumentOutOfRangeException>(() => s.Window(new PixelRect(0, 0, 0, 5)));
        Assert.Throws<ArgumentOutOfRangeException>(() => s.Window(new PixelRect(0, 0, WindowSurface.MaxSide + 1, 10)));
        Assert.Throws<ArgumentOutOfRangeException>(() => s.Window(new PixelRect(InfiniteSurface.MaxCoordinate - 5, 0, 10, 10)));
        WindowSurface w = s.Window(new PixelRect(0, 0, 10, 10));
        Assert.Throws<ArgumentOutOfRangeException>(() => w.ReadPixels(new PixelRect(5, 5, 6, 1)));
        Assert.Throws<ArgumentOutOfRangeException>(() => w.Pixel(10, 0));
    }

    // ---------- Camera ----------

    [Fact]
    public void ScreenAndWorldAreInverse()
    {
        var c = new Camera { Zoom = 2.5f, Offset = new Vector2(-300f, 120f) };
        var p = new Vector2(-12.5f, 777.25f);
        Vector2 back = c.ScreenToWorld(c.WorldToScreen(p));
        Assert.Equal(p.X, back.X, 3);
        Assert.Equal(p.Y, back.Y, 3);
    }

    [Fact]
    public void ZoomAtKeepsThePointUnderTheCursor()
    {
        var c = new Camera { Offset = new Vector2(40f, -10f) };
        var cursor = new Vector2(300f, 200f);
        Vector2 before = c.ScreenToWorld(cursor);
        c.ZoomAt(cursor, 3f);
        Assert.Equal(3f, c.Zoom, 4);
        Vector2 after = c.ScreenToWorld(cursor);
        Assert.Equal(before.X, after.X, 3);
        Assert.Equal(before.Y, after.Y, 3);
    }

    [Fact]
    public void ZoomAtStaysConsistentWhenTheZoomIsClamped()
    {
        var c = new Camera { Zoom = 60f };
        var cursor = new Vector2(10f, 10f);
        Vector2 before = c.ScreenToWorld(cursor);
        c.ZoomAt(cursor, 10f);
        Assert.Equal(Camera.MaxZoom, c.Zoom);
        Vector2 after = c.ScreenToWorld(cursor);
        Assert.Equal(before.X, after.X, 3);
        Assert.Equal(before.Y, after.Y, 3);
    }

    [Fact]
    public void ANonFiniteZoomIsIgnored()
    {
        var c = new Camera { Zoom = 2f };
        c.Zoom = float.NaN;
        c.Zoom = float.PositiveInfinity;
        Assert.Equal(2f, c.Zoom);
    }

    [Fact]
    public void PanMovesTheOffsetAndTheVisibleRectangleFollows()
    {
        var c = new Camera { Zoom = 2f, Offset = new Vector2(-100f, -50f) };
        Assert.Equal(new PixelRect(50, 25, 100, 50), c.VisibleWorldRect(new Vector2(200f, 100f)));
        c.Pan(new Vector2(20f, 0f));
        Assert.Equal(new PixelRect(40, 25, 100, 50), c.VisibleWorldRect(new Vector2(200f, 100f)));
    }

    [Fact]
    public void FrameFitsARectangleAndCentresIt()
    {
        var c = new Camera();
        c.Frame(new PixelRect(-100, -50, 100, 50), new Vector2(148f, 98f), 24f);
        Assert.Equal(1f, c.Zoom, 4);
        Vector2 centre = c.WorldToScreen(new Vector2(-50f, -25f));
        Assert.Equal(74f, centre.X, 3);
        Assert.Equal(49f, centre.Y, 3);
    }

    [Fact]
    public void AnEmptyFrameRectangleChangesNothing()
    {
        var c = new Camera { Zoom = 3f, Offset = new Vector2(1f, 2f) };
        c.Frame(PixelRect.Empty, new Vector2(100f, 100f));
        Assert.Equal(3f, c.Zoom);
        Assert.Equal(new Vector2(1f, 2f), c.Offset);
    }

    // ---------- strokes ----------

    [Fact]
    public void AStrokeAtNegativeCoordinatesEqualsTheSameStrokeOnAPlainSurface()
    {
        var origin = new Vector2(-700f, -500f);
        StrokePoint[] points = Path(origin + new Vector2(40f, 90f), 40);
        var window = new PixelRect(-700, -500, 300, 200);

        var surface = new InfiniteSurface();
        var runner = new InfiniteStrokeRunner();
        runner.Begin(surface, window, Brush(), points[0], seed: 5);
        runner.Extend(points.Skip(1));
        InfiniteOutcome outcome = runner.End();
        Assert.Equal(StrokeCommitStatus.Committed, outcome.Status);

        var plain = new Layer(Guid.NewGuid(), "plain", new TiledSurface(300, 200));
        var reference = new CpuStrokeRunner();
        StrokePoint[] local = [.. points.Select(p => p with { Position = p.Position - origin })];
        reference.Begin(plain, Brush(), local[0], null, seed: 5);
        reference.Extend(local.Skip(1));
        reference.End();

        Assert.Equal(((ICpuPixels)plain.Surface).ReadPixels(new PixelRect(0, 0, 300, 200)), surface.ReadPixels(window));
        PixelRect content = surface.ContentBounds();
        Assert.True(content.X < 0 && content.Y < 0 && content.Right <= 0 + 0 + (window.Right) && !content.IsEmpty);
        Assert.Equal(content, outcome.WorldDirty.Intersect(window).Intersect(content));
    }

    [Fact]
    public void TheSameStrokeMovedFarAwayGivesTheSamePixels()
    {
        byte[] Paint(Vector2 shift)
        {
            var s = new InfiniteSurface();
            var runner = new InfiniteStrokeRunner();
            // Found by this test: at x ≈ 1e5 a float step is 2^-7 px, so "local path + shift" is rounded and the stroke differs by one level.
            // Points on a 1/16-pixel grid are exact at this distance (12 bits + 17 bits < 24), so the comparison tests the engine, not float rounding.
            static float Grid(float v) => MathF.Round(v * 16f) / 16f;
            StrokePoint[] pts = [.. Path(new Vector2(30f, 70f), 30).Select(p => p with { Position = new Vector2(Grid(p.Position.X), Grid(p.Position.Y)) + shift })];
            var window = new PixelRect((int)shift.X, (int)shift.Y, 260, 180);
            runner.Begin(s, window, Brush(), pts[0], seed: 9);
            runner.Extend(pts.Skip(1));
            runner.End();
            return s.ReadPixels(window);
        }

        byte[] a = Paint(Vector2.Zero);
        Assert.Contains(a, b => b != 0);
        Assert.Equal(a, Paint(new Vector2(-123_456f, 98_304f)));
    }

    [Fact]
    public void TheSameSeedGivesTheSamePixelsAndTheStrokeEventsAreInWorldCoordinates()
    {
        var touched = new List<PixelRect>();
        var s = new InfiniteSurface();
        var runner = new InfiniteStrokeRunner();
        runner.WorldDabTouched += touched.Add;
        var window = new PixelRect(-5000, -5000, 400, 300);
        StrokePoint[] pts = Path(new Vector2(-4900f, -4900f), 20);
        runner.Begin(s, window, Brush(), pts[0], seed: 3);
        runner.Extend(pts.Skip(1));
        runner.End();
        Assert.NotEmpty(touched);
        Assert.All(touched, r => Assert.Equal(r, r.Intersect(window)));
    }

    [Fact]
    public void ACanvasStrokeIsOneUndoStepAndRedoGivesTheSamePixels()
    {
        var canvas = new InfiniteCanvas();
        var viewport = new Vector2(800f, 600f);
        canvas.Camera.Offset = new Vector2(2000f, 1500f);               // the screen shows world (-2000..-1200, -1500..-900)
        Stroke(canvas, Path(new Vector2(-1900f, -1400f), 40), viewport);
        PixelRect content = canvas.ContentBounds();
        Assert.False(content.IsEmpty);
        Assert.True(content.X < -1000 && content.Y < -800);
        byte[] painted = canvas.Surface.ReadPixels(content);
        Assert.Equal(1, canvas.History.UndoCount);

        canvas.Camera.Offset = new Vector2(-50000f, 90000f);            // the camera moves away; undo must not care
        Assert.True(canvas.Undo());
        Assert.True(canvas.ContentBounds().IsEmpty);
        Assert.Equal(0, canvas.Surface.AllocatedTiles);

        Assert.True(canvas.Redo());
        Assert.Equal(painted, canvas.Surface.ReadPixels(content));
    }

    [Fact]
    public void CancelPutsTheOriginalPixelsBack()
    {
        var canvas = new InfiniteCanvas();
        var viewport = new Vector2(500f, 400f);
        StrokePoint[] pts = Path(new Vector2(50f, 100f), 20);
        canvas.BeginStroke(Brush(), pts[0], viewport, 1);
        canvas.ExtendStroke(pts.Skip(1));
        Assert.False(canvas.ContentBounds().IsEmpty);
        canvas.CancelStroke();
        Assert.True(canvas.ContentBounds().IsEmpty);
        Assert.False(canvas.IsStroking);
        Assert.Equal(0, canvas.History.UndoCount);
    }

    [Fact]
    public void TwoStrokesFarApartKeepMemoryProportionalToPaintNotToDistance()
    {
        var canvas = new InfiniteCanvas();
        var viewport = new Vector2(600f, 400f);
        Stroke(canvas, Path(new Vector2(50f, 100f), 20), viewport);
        canvas.Camera.Offset = new Vector2(-200_000f, 300_000f);
        Stroke(canvas, Path(new Vector2(200_050f, -299_900f), 20), viewport);
        PixelRect content = canvas.ContentBounds();
        Assert.True(content.Width > 200_000 && content.Height > 299_000);
        Assert.InRange(canvas.Surface.AllocatedTiles, 2, 40);
        Assert.Equal(2, canvas.History.UndoCount);
    }

    [Fact]
    public void ChooseWindowAddsAMarginCapsTheSizeAndStaysInsideTheLimits()
    {
        PixelRect small = InfiniteCanvas.ChooseWindow(new PixelRect(0, 0, 800, 600), new Vector2(10f, 10f));
        Assert.Equal(new PixelRect(-64, -64, 928, 728), small);

        var first = new Vector2(100_000f, -100_000f);
        PixelRect big = InfiniteCanvas.ChooseWindow(new PixelRect(0, -200_000, 200_000, 200_000), first);
        Assert.Equal(InfiniteCanvas.MaxWindowSide, big.Width);
        Assert.Equal(InfiniteCanvas.MaxWindowSide, big.Height);
        Assert.True(big.X <= first.X && first.X < big.Right && big.Y <= first.Y && first.Y < big.Bottom);

        PixelRect edge = InfiniteCanvas.ChooseWindow(new PixelRect(InfiniteSurface.MaxCoordinate - 100, 0, 100, 100), new Vector2(InfiniteSurface.MaxCoordinate - 50f, 50f));
        Assert.Equal(edge, edge.Intersect(InfiniteSurface.Limits));
    }

    // ---------- export ----------

    [Fact]
    public void ExportingContentGivesAPngTheSizeOfTheContentBounds()
    {
        var canvas = new InfiniteCanvas();
        Assert.Null(canvas.ExportPng(ExportArea.Content));
        canvas.Camera.Offset = new Vector2(500f, 400f);                 // the screen shows world (-500..300, -400..200)
        Stroke(canvas, Path(new Vector2(-400f, -300f), 25), new Vector2(800f, 600f));
        PixelRect content = canvas.ContentBounds();

        byte[]? png = canvas.ExportPng(ExportArea.Content);
        Assert.NotNull(png);
        DecodedImage image = PngDecoder.Decode(png);
        Assert.Equal(content.Width, image.Width);
        Assert.Equal(content.Height, image.Height);
        byte[] premultiplied = canvas.Surface.ReadPixels(content);
        for (int i = 3; i < premultiplied.Length; i += 4) Assert.Equal(premultiplied[i], image.Rgba[i]);
    }

    [Fact]
    public void UnpremultiplyIsExactForOpaqueAndHalfAlphaAndZeroForTransparent()
    {
        var s = new InfiniteSurface();
        s.WritePixels(new PixelRect(0, 0, 3, 1), new byte[] { 10, 20, 30, 255, 64, 0, 0, 128, 0, 0, 0, 0 });
        byte[] straight = InfiniteExport.StraightRgba(s, new PixelRect(0, 0, 3, 1));
        Assert.Equal([10, 20, 30, 255, 128, 0, 0, 128, 0, 0, 0, 0], straight);
    }

    [Fact]
    public void FrameAndContentAreasAreSeparateConcepts()
    {
        var canvas = new InfiniteCanvas();
        Assert.True(canvas.AreaOf(ExportArea.Frame).IsEmpty);
        canvas.Frame = new PixelRect(0, 0, 100, 50);
        Assert.Equal(new PixelRect(0, 0, 100, 50), canvas.AreaOf(ExportArea.Frame));
        canvas.Surface.SetPixel(-20, 10, new Vector4(0, 0, 0, 1));
        Assert.Equal(new PixelRect(-20, 10, 1, 1), canvas.AreaOf(ExportArea.Content));
        Assert.Equal(new PixelRect(-20, 0, 120, 50), canvas.AreaOf(ExportArea.ContentAndFrame));
        PixelRect framed = canvas.AreaOf(ExportArea.Frame);
        Assert.Equal(DecodedWidth(canvas.ExportPng(ExportArea.Frame)), framed.Width);
    }

    private static int DecodedWidth(byte[]? png) => PngDecoder.Decode(png ?? throw new InvalidOperationException("no png")).Width;

    // ---------- renderer ----------

    [Fact]
    public void TheRendererPlacesAWorldPixelAtTheScreenPositionTheCameraSays()
    {
        var s = new InfiniteSurface();
        s.SetPixel(-3, -3, new Vector4(1, 0, 0, 1));
        var camera = new Camera { Offset = new Vector2(10f, 10f) };
        var buffer = new byte[20 * 20 * 4];
        InfiniteRenderer.Render(s, camera, 20, 20, buffer, bgra: false, new Vector3(1f, 1f, 1f));
        Assert.Equal([255, 0, 0, 255], buffer.AsSpan((7 * 20 + 7) * 4, 4).ToArray());
        Assert.Equal([255, 255, 255, 255], buffer.AsSpan((8 * 20 + 8) * 4, 4).ToArray());
        Assert.Equal([255, 255, 255, 255], buffer.AsSpan((6 * 20 + 6) * 4, 4).ToArray());
    }

    [Fact]
    public void ZoomTwoMakesEveryWorldPixelTwoByTwoOnScreenAndBgraSwapsTheChannels()
    {
        var s = new InfiniteSurface();
        s.SetPixel(0, 0, new Vector4(1, 0, 0, 1));
        var camera = new Camera { Zoom = 2f };
        var rgba = new byte[6 * 6 * 4];
        var bgra = new byte[6 * 6 * 4];
        InfiniteRenderer.Render(s, camera, 6, 6, rgba, false, Vector3.One);
        InfiniteRenderer.Render(s, camera, 6, 6, bgra, true, Vector3.One);
        foreach ((int x, int y) in new[] { (0, 0), (1, 0), (0, 1), (1, 1) }) Assert.Equal(255, rgba[(y * 6 + x) * 4]);
        Assert.Equal(0, rgba[(1 * 6 + 1) * 4 + 1]);
        Assert.Equal(255, rgba[(2 * 6 + 2) * 4 + 1]);          // world (1,1) is empty: white
        Assert.Equal(0, bgra[0]);                                // B
        Assert.Equal(255, bgra[2]);                              // R
    }

    [Fact]
    public void HalfTransparentPaintMixesWithTheBackgroundAndTheFrameDarkensTheOutside()
    {
        var s = new InfiniteSurface();
        s.WritePixels(new PixelRect(0, 0, 1, 1), new byte[] { 0, 0, 0, 128 });      // premultiplied black at 50 %
        var buffer = new byte[4 * 1 * 4];
        InfiniteRenderer.Render(s, new Camera(), 4, 1, buffer, false, Vector3.One, new PixelRect(0, 0, 2, 1));
        Assert.Equal(127, buffer[0]);                                              // 255 × (1 − 128/255) = 127
        Assert.Equal(255, buffer[4]);                                              // inside the frame, empty: pure background
        Assert.Equal((byte)MathF.Round(255f * InfiniteRenderer.OutsideFrameFactor), buffer[8]);
    }

    [Fact]
    public void AViewOfAHugeFarAwayPlaneRendersWithoutTouchingMemory()
    {
        var s = new InfiniteSurface();
        var camera = new Camera { Zoom = 1f / 64f, Offset = new Vector2(-4_000_000f, 4_000_000f) };
        var buffer = new byte[64 * 48 * 4];
        InfiniteRenderer.Render(s, camera, 64, 48, buffer, false, new Vector3(0.5f, 0.5f, 0.5f));
        Assert.Equal(0, s.AllocatedTiles);
        Assert.Equal(128, buffer[0]);
    }
}

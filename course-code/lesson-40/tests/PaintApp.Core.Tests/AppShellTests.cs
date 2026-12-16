using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Artboards;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Smudge;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 25b: the pieces behind the main window (new document, tools, viewport, shapes, screen raster, color pair, CPU stroke runner). CPU only, fixed seeds.</summary>
public class AppShellTests
{
    private static readonly Vector4 Red = new(1f, 0f, 0f, 1f);

    // ---------- new document ----------

    [Fact]
    public void Presets_A4At300Dpi_Is2480x3508()
    {
        DocumentPreset a4 = DocumentPresets.All.Single(p => p.Name == "A4 · 300 dpi");
        Assert.Equal((2480, 3508), (a4.Width, a4.Height));
        Assert.Equal(300, a4.Dpi);
    }

    [Fact]
    public void Presets_AreAllValid_AndNamesAreUnique()
    {
        foreach (DocumentPreset p in DocumentPresets.All)
            Assert.Null(NewDocumentSpec.FromPreset(p).Validate());
        Assert.Equal(DocumentPresets.All.Count, DocumentPresets.All.Select(p => p.Name).Distinct().Count());
        Assert.Contains("Print", DocumentPresets.Categories);
    }

    [Fact]
    public void Spec_FromPreset_CanSwitchOrientation()
    {
        DocumentPreset portrait = DocumentPresets.All.Single(p => p.Name == "HD 1080p").Rotated;
        Assert.True(portrait.Height > portrait.Width);
        var landscape = NewDocumentSpec.FromPreset(portrait, landscape: true);
        Assert.Equal((1920, 1080), (landscape.Width, landscape.Height));
        var again = NewDocumentSpec.FromPreset(portrait, landscape: false);
        Assert.Equal((1080, 1920), (again.Width, again.Height));
    }

    [Theory]
    [InlineData(0, 10, false)]
    [InlineData(10, -3, false)]
    [InlineData(16385, 10, false)]
    [InlineData(10000, 10000, false)]
    [InlineData(8000, 8000, true)]
    [InlineData(1, 1, true)]
    public void Spec_Validate_EnforcesTheLimits(int w, int h, bool valid) =>
        Assert.Equal(valid, new NewDocumentSpec("x", w, h).Validate() is null);

    [Fact]
    public void Spec_BadDpi_IsRejected() => Assert.NotNull(new NewDocumentSpec("x", 10, 10, Dpi: 0).Validate());

    [Fact]
    public void Factory_WithArtboard_WrapsTheBackgroundLayer_AndStartsClean()
    {
        DocumentSession s = DocumentFactory.Create(new NewDocumentSpec("Poster", 100, 60, 72, ArtboardBackground.White));
        Assert.Single(s.Document.Artboards.Active);
        Artboard board = s.Document.Artboards.Active[0];
        Assert.Equal("Poster", board.Name);
        Assert.Equal(new PixelRect(0, 0, 100, 60), board.Bounds);
        Assert.False(s.History.CanUndo);
        Assert.False(s.Dirty.IsDirty);
        Assert.Equal(255, ArtboardCompositor.Render(s.Document, board, ExportScope.ArtboardOnly)[3]);
    }

    [Fact]
    public void Factory_WithoutArtboard_FillsTheLayer()
    {
        DocumentSession s = DocumentFactory.Create(new NewDocumentSpec("Plain", 20, 10, 72, new ArtboardBackground(0, 128, 255, 255), WithArtboard: false));
        Assert.Empty(s.Document.Artboards.Active);
        var layer = (Layer)s.Document.Tree.Root.Children[0];
        Vector4 p = ((CpuLayerSurface)layer.Surface).Pixel(3, 3);
        Assert.Equal(1f, p.W, 3);
        Assert.Equal(1f, p.Z, 3);
        Assert.Equal(0f, p.X, 3);
        Assert.Equal(layer.Id, s.Document.ActiveNodeId);
    }

    [Fact]
    public void Factory_RefusesAnInvalidSpec() =>
        Assert.Throws<ArgumentException>(() => DocumentFactory.Create(new NewDocumentSpec("x", 0, 5)));

    // ---------- tools ----------

    [Fact]
    public void Tools_EveryKindHasExactlyOneEntry()
    {
        ToolKind[] kinds = Enum.GetValues<ToolKind>();
        Assert.Equal(kinds.Length, ToolCatalog.All.Count);
        foreach (ToolKind k in kinds) Assert.Equal(k, ToolCatalog.Of(k).Kind);
    }

    [Fact]
    public void Tools_ShortcutCycling_WrapsAround_AndIgnoresCase()
    {
        Assert.Equal(ToolKind.SelectRectangle, ToolCatalog.ForShortcut('m', null)!.Kind);
        Assert.Equal(ToolKind.SelectEllipse, ToolCatalog.ForShortcut('M', ToolKind.SelectRectangle)!.Kind);
        Assert.Equal(ToolKind.SelectRectangle, ToolCatalog.ForShortcut('M', ToolKind.SelectEllipse)!.Kind);
        Assert.Equal(ToolKind.Brush, ToolCatalog.ForShortcut('B', ToolKind.Hand)!.Kind);
        Assert.Null(ToolCatalog.ForShortcut('7', null));
    }

    [Fact]
    public void Tools_Classification()
    {
        Assert.True(ToolCatalog.IsShape(ToolKind.ShapeStar));
        Assert.False(ToolCatalog.IsShape(ToolKind.Pen));
        Assert.True(ToolCatalog.IsSelection(ToolKind.SelectLasso));
        Assert.True(ToolCatalog.Of(ToolKind.Smudge).NeedsPixelLayer);
        Assert.False(ToolCatalog.Of(ToolKind.Hand).NeedsPixelLayer);
        Assert.All(ToolCatalog.All, t => Assert.False(string.IsNullOrWhiteSpace(t.Hint)));
    }

    // ---------- viewport ----------

    [Fact]
    public void Zoom_AtACursorPoint_KeepsTheCanvasPointUnderTheCursor()
    {
        var view = new ViewTransform { Zoom = 1.5f, Offset = new Vector2(30, 20) };
        var cursor = new Vector2(400, 300);
        Vector2 before = view.ScreenToCanvas(cursor);
        ViewportMath.ZoomAt(view, cursor, 6f);
        Vector2 after = view.ScreenToCanvas(cursor);
        Assert.Equal(before.X, after.X, 3);
        Assert.Equal(before.Y, after.Y, 3);
        Assert.Equal(6f, view.Zoom);
    }

    [Fact]
    public void Zoom_IsClamped_AndStillKeepsThePoint()
    {
        var view = new ViewTransform { Zoom = 1f, Offset = new Vector2(10, 10) };
        var cursor = new Vector2(100, 100);
        Vector2 canvas = view.ScreenToCanvas(cursor);
        ViewportMath.ZoomAt(view, cursor, 1000f);
        Assert.Equal(ViewTransform.MaxZoom, view.Zoom);
        Vector2 back = view.CanvasToScreen(canvas);
        Assert.Equal(cursor.X, back.X, 2);
    }

    [Fact]
    public void Zoom_WheelAndSteps()
    {
        var view = new ViewTransform();
        ViewportMath.ZoomByWheel(view, Vector2.Zero, 2);
        Assert.Equal(1.21f, view.Zoom, 3);
        ViewportMath.ZoomByWheel(view, Vector2.Zero, -2);
        Assert.Equal(1f, view.Zoom, 3);

        Assert.Equal(1.5f, ViewportMath.NextStep(1f, zoomIn: true), 3);
        Assert.Equal(0.667f, ViewportMath.NextStep(1f, zoomIn: false), 3);
        Assert.Equal(64f, ViewportMath.NextStep(64f, zoomIn: true));
        Assert.Equal(0.02f, ViewportMath.NextStep(0.02f, zoomIn: false));
    }

    [Fact]
    public void Pan_AddsTheDelta_AndActualSizeKeepsTheCenter()
    {
        var view = new ViewTransform { Zoom = 3f, Offset = new Vector2(5, 5) };
        ViewportMath.Pan(view, new Vector2(10, -2));
        Assert.Equal(new Vector2(15, 3), view.Offset);

        var viewport = new Vector2(800, 600);
        Vector2 centerCanvas = view.ScreenToCanvas(viewport / 2);
        ViewportMath.ActualSize(view, viewport);
        Assert.Equal(1f, view.Zoom);
        Assert.Equal(centerCanvas.X, view.ScreenToCanvas(viewport / 2).X, 2);
        Assert.Equal("100%", ViewportMath.Label(1f));
        Assert.Equal("2.0%", ViewportMath.Label(0.02f));
    }

    // ---------- shapes ----------

    [Fact]
    public void Drag_Box_NormalizesAnyDirection_SquareAndCenter()
    {
        DragBox plain = ShapeDrag.Box(new Vector2(50, 50), new Vector2(10, 30), square: false, fromCenter: false);
        Assert.Equal(new DragBox(10, 30, 40, 20), plain);

        DragBox square = ShapeDrag.Box(new Vector2(50, 50), new Vector2(10, 30), square: true, fromCenter: false);
        Assert.Equal(new DragBox(10, 10, 40, 40), square);

        DragBox center = ShapeDrag.Box(new Vector2(50, 50), new Vector2(60, 70), square: false, fromCenter: true);
        Assert.Equal(new DragBox(40, 30, 20, 40), center);
        Assert.Equal(new Vector2(50, 50), center.Center);
    }

    [Fact]
    public void Drag_SnapAngle_RoundsToMultiplesOf45_AndKeepsLength()
    {
        Vector2 snapped = ShapeDrag.SnapAngle(Vector2.Zero, new Vector2(100, 10));
        Assert.Equal(100.499f, snapped.Length(), 2);
        Assert.Equal(0f, snapped.Y, 3);
        Vector2 diagonal = ShapeDrag.SnapAngle(Vector2.Zero, new Vector2(50, 60));
        Assert.Equal(diagonal.X, diagonal.Y, 3);
    }

    [Theory]
    [InlineData(ShapeKind.Rectangle)]
    [InlineData(ShapeKind.RoundedRectangle)]
    [InlineData(ShapeKind.Ellipse)]
    [InlineData(ShapeKind.Polygon)]
    [InlineData(ShapeKind.Star)]
    [InlineData(ShapeKind.Line)]
    public void Drag_Build_ReturnsAPath_OrNullForATinyDrag(ShapeKind kind)
    {
        var options = new ShapeOptions();
        Assert.False(ShapeDrag.Build(kind, new Vector2(10, 10), new Vector2(60, 40), options, shift: false, alt: false)!.IsEmpty);
        Assert.Null(ShapeDrag.Build(kind, new Vector2(10, 10), new Vector2(10.2f, 10.2f), options, shift: false, alt: false));
    }

    [Fact]
    public void Drag_Options_AreClamped()
    {
        var wild = new ShapeOptions(Sides: 1000, StarPoints: 1, InnerRatio: 5f, CornerRadius: 9999f);
        Assert.NotNull(ShapeDrag.Build(ShapeKind.Polygon, Vector2.Zero, new Vector2(30, 0), wild, false, false));
        Assert.NotNull(ShapeDrag.Build(ShapeKind.Star, Vector2.Zero, new Vector2(30, 0), wild, false, false));
        Assert.NotNull(ShapeDrag.Build(ShapeKind.RoundedRectangle, Vector2.Zero, new Vector2(30, 10), wild, false, false));
    }

    // ---------- screen raster ----------

    [Fact]
    public void Raster_EmptyDocument_ShowsTheCheckerboard()
    {
        DocumentSession s = DocumentFactory.Create(new NewDocumentSpec("x", 32, 16, WithArtboard: false));
        var bgra = new byte[32 * 16 * 4];
        DocumentRaster.Refresh(s.Document, new PixelRect(0, 0, 32, 16), bgra);
        byte light = (byte)MathF.Round(DocumentRaster.CheckerLight * 255);
        byte dark = (byte)MathF.Round(DocumentRaster.CheckerDark * 255);
        Assert.Equal(light, bgra[0]);
        Assert.Equal(dark, bgra[DocumentRaster.CheckerSize * 4]);
        Assert.Equal(255, bgra[3]);
    }

    [Fact]
    public void Raster_PaintedPixel_IsBgr_AndOnlyTheRectIsRefreshed()
    {
        DocumentSession s = DocumentFactory.Create(new NewDocumentSpec("x", 32, 16, WithArtboard: false));
        var layer = (Layer)s.Document.Tree.Root.Children[0];
        ((CpuLayerSurface)layer.Surface).SetPixel(5, 4, Red);

        var bgra = new byte[32 * 16 * 4];
        DocumentRaster.Refresh(s.Document, new PixelRect(0, 0, 4, 4), bgra); // does not include (5,4)
        int i = (4 * 32 + 5) * 4;
        Assert.Equal(0, bgra[i + 3]);

        DocumentRaster.Refresh(s.Document, new PixelRect(4, 3, 4, 4), bgra);
        Assert.Equal(new byte[] { 0, 0, 255, 255 }, bgra.AsSpan(i, 4).ToArray());
        DocumentRaster.Refresh(s.Document, new PixelRect(-50, -50, 5, 5), bgra); // fully outside: no exception
        Assert.Throws<ArgumentException>(() => DocumentRaster.Refresh(s.Document, new PixelRect(0, 0, 1, 1), new byte[4]));
    }

    // ---------- colors ----------

    [Fact]
    public void ColorPair_SwapReset_AndEvents()
    {
        var pair = new ColorPair();
        int changes = 0;
        pair.Changed += () => changes++;
        pair.Foreground = new Rgba8(10, 20, 30);
        pair.Foreground = new Rgba8(10, 20, 30); // same value: no event
        Assert.Equal(1, changes);

        pair.Swap();
        Assert.Equal(Rgba8.White, pair.Foreground);
        Assert.Equal(new Rgba8(10, 20, 30), pair.Background);
        pair.Reset();
        Assert.Equal((Rgba8.Black, Rgba8.White), (pair.Foreground, pair.Background));
    }

    [Fact]
    public void Rgba8_Conversions_RoundTrip()
    {
        var c = new Rgba8(255, 128, 0, 64);
        Assert.Equal(c, Rgba8.FromVector4(c.ToVector4()));
        Assert.Equal("#FF800040", c.ToHex());
        Assert.Equal("#FF8000", new Rgba8(255, 128, 0).ToHex());
        Assert.Equal(128, c.ToVectorColor().G);
    }

    // ---------- stroke runner ----------

    private static (Layer Layer, CpuLayerSurface Surface) NewLayer(int w = 64, int h = 48)
    {
        var surface = new CpuLayerSurface(w, h);
        return (new Layer(Guid.NewGuid(), "L", surface), surface);
    }

    private static BrushSettings RedBrush() => new() { Diameter = 10f, Hardness = 1f, Color = Red };

    private static StrokePoint P(float x, float y) => new(new Vector2(x, y), 1f);

    private static StrokeOutcome Line(CpuStrokeRunner runner, Layer layer, BrushSettings brush, SelectionMask? selection = null)
    {
        Assert.Equal(StrokeCommitStatus.Committed, runner.Begin(layer, brush, P(10, 20), selection, seed: 7));
        runner.Extend([P(20, 20), P(30, 20), P(40, 20)]);
        return runner.End();
    }

    [Fact]
    public void Runner_PaintsTheLayer_AndOneUndoStepRestoresIt()
    {
        (Layer layer, CpuLayerSurface surface) = NewLayer();
        byte[] original = surface.ReadPixels(new PixelRect(0, 0, 64, 48));

        StrokeOutcome outcome = Line(new CpuStrokeRunner(), layer, RedBrush());
        Assert.Equal(StrokeCommitStatus.Committed, outcome.Status);
        Assert.Equal(Red, surface.Pixel(25, 20));
        Assert.Equal(0f, surface.Pixel(25, 40).W);

        byte[] painted = surface.ReadPixels(new PixelRect(0, 0, 64, 48));
        outcome.Command!.Undo();
        Assert.Equal(original, surface.ReadPixels(new PixelRect(0, 0, 64, 48)));
        outcome.Command.Redo();
        Assert.Equal(painted, surface.ReadPixels(new PixelRect(0, 0, 64, 48)));
    }

    [Fact]
    public void Runner_LivePreview_ChangesTheLayerBeforeTheEnd()
    {
        (Layer layer, CpuLayerSurface surface) = NewLayer();
        var runner = new CpuStrokeRunner();
        runner.Begin(layer, RedBrush(), P(10, 20), null, seed: 7);
        PixelRect touched = runner.Extend([P(30, 20)]);
        Assert.False(touched.IsEmpty);
        Assert.True(surface.Pixel(20, 20).W > 0.99f);
        runner.End();
    }

    [Fact]
    public void Runner_IsDeterministic_ForTheSameSeed()
    {
        (Layer a, CpuLayerSurface sa) = NewLayer();
        (Layer b, CpuLayerSurface sb) = NewLayer();
        BrushSettings brush = RedBrush();
        Line(new CpuStrokeRunner(), a, brush);
        Line(new CpuStrokeRunner(), b, brush);
        Assert.Equal(sa.ReadPixels(new PixelRect(0, 0, 64, 48)), sb.ReadPixels(new PixelRect(0, 0, 64, 48)));
    }

    [Fact]
    public void Runner_Eraser_RemovesPaint()
    {
        (Layer layer, CpuLayerSurface surface) = NewLayer();
        surface.Fill(new PixelRect(0, 0, 64, 48), Red);
        BrushSettings eraser = RedBrush();
        eraser.Mode = BrushMode.Erase;
        StrokeOutcome outcome = Line(new CpuStrokeRunner(), layer, eraser);
        Assert.Equal(0f, surface.Pixel(25, 20).W, 3);
        Assert.Equal(1f, surface.Pixel(25, 40).W, 3);
        Assert.Equal("Erase", outcome.Command!.Name);
    }

    [Fact]
    public void Runner_Refuses_LockedHiddenAndMissingLayers()
    {
        (Layer layer, _) = NewLayer();
        var runner = new CpuStrokeRunner();
        Assert.Equal(StrokeCommitStatus.NoLayer, runner.Begin(null, RedBrush(), P(1, 1), null));
        layer.Locked = true;
        Assert.Equal(StrokeCommitStatus.LayerLocked, runner.Begin(layer, RedBrush(), P(1, 1), null));
        layer.Locked = false;
        layer.Visible = false;
        Assert.Equal(StrokeCommitStatus.LayerHidden, runner.Begin(layer, RedBrush(), P(1, 1), null));
        Assert.False(runner.IsActive);
    }

    [Fact]
    public void Runner_Selection_RestrictsPreviewAndResult()
    {
        (Layer layer, CpuLayerSurface surface) = NewLayer();
        SelectionMask left = SelectionShapes.Rectangle(64, 48, 0, 0, 25, 48);
        StrokeOutcome outcome = Line(new CpuStrokeRunner(), layer, RedBrush(), left);
        Assert.Equal(Red, surface.Pixel(15, 20));
        Assert.Equal(0f, surface.Pixel(35, 20).W);
        Assert.NotNull(outcome.Command);
    }

    [Fact]
    public void Runner_StrokeOutsideTheSelection_ChangesNothing()
    {
        (Layer layer, CpuLayerSurface surface) = NewLayer();
        SelectionMask corner = SelectionShapes.Rectangle(64, 48, 50, 40, 64, 48);
        StrokeOutcome outcome = Line(new CpuStrokeRunner(), layer, RedBrush(), corner);
        Assert.Equal(StrokeCommitStatus.NothingChanged, outcome.Status);
        Assert.Null(outcome.Command);
        Assert.Equal(0f, surface.Pixel(25, 20).W);
    }

    [Fact]
    public void Runner_Cancel_RestoresTheLayer()
    {
        (Layer layer, CpuLayerSurface surface) = NewLayer();
        byte[] original = surface.ReadPixels(new PixelRect(0, 0, 64, 48));
        var runner = new CpuStrokeRunner();
        runner.Begin(layer, RedBrush(), P(10, 20), null, seed: 3);
        runner.Extend([P(40, 20)]);
        Assert.NotEqual(original, surface.ReadPixels(new PixelRect(0, 0, 64, 48)));
        runner.Cancel();
        Assert.Equal(original, surface.ReadPixels(new PixelRect(0, 0, 64, 48)));
        Assert.False(runner.IsActive);
    }

    [Fact]
    public void Runner_CanRunTwoStrokesInARow()
    {
        (Layer layer, CpuLayerSurface surface) = NewLayer();
        var runner = new CpuStrokeRunner();
        Line(runner, layer, RedBrush());
        StrokeOutcome second = Line(runner, layer, RedBrush());
        Assert.Equal(StrokeCommitStatus.Committed, second.Status);
        Assert.Equal(Red, surface.Pixel(25, 20));
    }

    [Fact]
    public void Runner_Smudge_DragsColorAcrossAnEdge_AndUndoRestores()
    {
        (Layer layer, CpuLayerSurface surface) = NewLayer();
        surface.Fill(new PixelRect(0, 0, 32, 48), Red);
        byte[] original = surface.ReadPixels(new PixelRect(0, 0, 64, 48));

        BrushSettings smudge = new() { Diameter = 12f, Hardness = 1f };
        SmudgeBrush settings = smudge.Get<SmudgeBrush>();
        settings.Enabled = true;
        settings.Strength = 1f;

        var runner = new CpuStrokeRunner();
        runner.Begin(layer, smudge, P(20, 20), null, seed: 1);
        runner.Extend([P(26, 20), P(32, 20), P(38, 20), P(44, 20)]);
        StrokeOutcome outcome = runner.End();

        Assert.Equal(StrokeCommitStatus.Committed, outcome.Status);
        Assert.True(surface.Pixel(38, 20).W > 0.2f, "red was dragged to the right of the edge");
        outcome.Command!.Undo();
        Assert.Equal(original, surface.ReadPixels(new PixelRect(0, 0, 64, 48)));
    }
}

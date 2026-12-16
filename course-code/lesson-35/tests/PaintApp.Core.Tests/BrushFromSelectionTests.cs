using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;
using PaintApp.Core.Presets;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Tests;

public class BrushFromSelectionTests
{
    private static readonly Vector4 Black = new(0f, 0f, 0f, 1f);
    private static readonly Vector4 White = new(1f, 1f, 1f, 1f);

    /// <summary>A surface that stores rows bottom-first, like the GPU one: it wraps a top-first surface and flips on read.</summary>
    private sealed class BottomFirstSurface(CpuLayerSurface inner) : ILayerSurface
    {
        public int Width => inner.Width;
        public int Height => inner.Height;
        public byte[] ReadPixels(PixelRect rect) => PixelRows.FlipVertical(inner.ReadPixels(rect), rect.Width, rect.Height);
        public void WritePixels(PixelRect rect, byte[] rgba) => inner.WritePixels(rect, PixelRows.FlipVertical(rgba, rect.Width, rect.Height));
    }

    private static TipMask Tip(SelectionMask? selection, ILayerSurface layer, TipFromSelectionOptions? options = null,
        SurfaceRowOrder order = SurfaceRowOrder.TopFirst)
    {
        TipFromSelectionResult r = BrushFromSelection.Create(selection, layer, order, options ?? new TipFromSelectionOptions());
        Assert.True(r.Succeeded, r.Error);
        return r.Tip!;
    }

    private static byte At(TipMask t, int x, int y) => t.Alpha[y * t.Width + x];

    private static CpuLayerSurface WhitePage(int w, int h)
    {
        var s = new CpuLayerSurface(w, h);
        s.Fill(new PixelRect(0, 0, w, h), White);
        return s;
    }

    // ---------- sources ----------

    [Fact]
    public void LuminanceSource_BlackIsOpaque_WhiteIsNothing_GrayIsInBetween()
    {
        CpuLayerSurface page = WhitePage(30, 10);
        page.Fill(new PixelRect(0, 0, 10, 10), Black);
        page.Fill(new PixelRect(10, 0, 10, 10), new Vector4(0.5f, 0.5f, 0.5f, 1f));
        TipMask tip = Tip(null, page);

        Assert.Equal(255, At(tip, 5, 10));    // tip is 30 x 30 (padded); the picture is centered vertically: rows 10..19
        Assert.InRange(At(tip, 15, 10), 126, 129);
        Assert.Equal(0, At(tip, 25, 10));
    }

    [Fact]
    public void LuminanceSource_UsesTheRec709Weights()
    {
        var page = new CpuLayerSurface(2, 1);
        page.Fill(new PixelRect(0, 0, 1, 1), new Vector4(1f, 0f, 0f, 1f)); // pure red: luminance 0.2126 -> ink 0.7874
        page.Fill(new PixelRect(1, 0, 1, 1), new Vector4(0f, 1f, 0f, 1f)); // pure green: luminance 0.7152 -> ink 0.2848
        TipMask tip = Tip(null, page);
        Assert.Equal(2, tip.Width);
        Assert.InRange(At(tip, 0, 0), 200, 202);   // 0.7874 * 255 = 200.8
        Assert.InRange(At(tip, 1, 0), 72, 74);     // 0.2848 * 255 = 72.6
    }

    [Fact]
    public void LuminanceSource_TransparentPixelsAreWhitePaper_SoTheyGiveNoInk()
    {
        var page = new CpuLayerSurface(6, 6);
        page.Fill(new PixelRect(2, 2, 2, 2), Black);
        TipMask tip = Tip(null, page);
        Assert.Equal(255, At(tip, 2, 2));
        Assert.Equal(0, At(tip, 0, 0));
        Assert.Equal(0, At(tip, 5, 5));
    }

    [Fact]
    public void AlphaSource_InkIsTheLayerAlpha()
    {
        var page = new CpuLayerSurface(4, 1);
        page.Fill(new PixelRect(0, 0, 1, 1), new Vector4(1f, 0f, 0f, 1f));
        page.Fill(new PixelRect(1, 0, 1, 1), new Vector4(0f, 0f, 1f, 0.5f));
        TipMask tip = Tip(null, page, new TipFromSelectionOptions(TipSource.LayerAlpha));
        Assert.Equal(255, At(tip, 0, 1));          // 4 x 4 tip, one row of picture in rows 1..1 (padded: (4-1)/2 = 1)
        Assert.InRange(At(tip, 1, 1), 127, 129);
        Assert.Equal(0, At(tip, 2, 1));
    }

    [Fact]
    public void ShapeSource_TheTipIsTheSelectionItself_WithItsSoftEdge()
    {
        var page = WhitePage(40, 40);
        SelectionMask selection = SelectionShapes.Ellipse(40, 40, 20f, 20f, 15f, 15f).Feather(6f);
        TipMask tip = Tip(selection, page, new TipFromSelectionOptions(TipSource.SelectionShape, TrimToInk: true));

        Assert.Equal(255, At(tip, tip.Width / 2, tip.Height / 2));
        Assert.True(At(tip, 0, tip.Height / 2) < 40);                 // fades out toward the edge
        Assert.Contains(tip.Alpha.ToArray(), v => v is > 20 and < 235); // has a real gradient
    }

    [Fact]
    public void Invert_SwapsInkAndPaper()
    {
        CpuLayerSurface page = WhitePage(4, 4);
        page.Fill(new PixelRect(0, 0, 2, 4), Black);
        TipMask tip = Tip(null, page, new TipFromSelectionOptions(Invert: true));
        Assert.Equal(0, At(tip, 0, 0));
        Assert.Equal(255, At(tip, 3, 0));
    }

    [Fact]
    public void SelectionCoverage_MultipliesTheInk()
    {
        CpuLayerSurface page = WhitePage(2, 1);
        page.Fill(new PixelRect(0, 0, 2, 1), Black);
        var selection = new SelectionMask(2, 1, [255, 128]);
        TipMask tip = Tip(selection, page);
        Assert.Equal(255, At(tip, 0, 0));
        Assert.Equal(128, At(tip, 1, 0));
    }

    // ---------- geometry of the result ----------

    [Fact]
    public void ANonSquareSelection_IsPaddedToASquare_SoItIsNotStretched()
    {
        CpuLayerSurface page = WhitePage(60, 40);
        page.Fill(new PixelRect(10, 10, 40, 10), Black);
        SelectionMask selection = SelectionShapes.Rectangle(60, 40, 10, 10, 50, 20);
        TipMask tip = Tip(selection, page);

        Assert.Equal(40, tip.Width);
        Assert.Equal(40, tip.Height);
        Assert.Equal(0, At(tip, 20, 5));     // padding above
        Assert.Equal(255, At(tip, 0, 15));   // the 40 x 10 strip is in rows 15..24
        Assert.Equal(255, At(tip, 39, 24));
        Assert.Equal(0, At(tip, 20, 25));    // padding below
    }

    [Fact]
    public void ATallSelection_IsPaddedOnTheLeftAndRight()
    {
        CpuLayerSurface page = WhitePage(40, 60);
        page.Fill(new PixelRect(10, 5, 10, 50), Black);
        SelectionMask selection = SelectionShapes.Rectangle(40, 60, 10, 5, 20, 55);
        TipMask tip = Tip(selection, page);

        Assert.Equal(50, tip.Width);
        Assert.Equal(50, tip.Height);
        Assert.Equal(0, At(tip, 5, 25));     // padding on the left
        Assert.Equal(255, At(tip, 20, 0));   // the 10 x 50 strip is in columns 20..29
        Assert.Equal(255, At(tip, 29, 49));
        Assert.Equal(0, At(tip, 30, 25));    // padding on the right
    }

    [Fact]
    public void TrimToInk_CropsTheEmptyMargin_AndKeepsTheInkCentered()
    {
        CpuLayerSurface page = WhitePage(30, 30);
        page.Fill(new PixelRect(10, 12, 6, 6), Black);
        TipMask untrimmed = Tip(null, page);
        TipMask trimmed = Tip(null, page, new TipFromSelectionOptions(TrimToInk: true));

        Assert.Equal(30, untrimmed.Width);
        Assert.Equal(6, trimmed.Width);
        Assert.All(trimmed.Alpha.ToArray(), v => Assert.Equal(255, v));
    }

    [Fact]
    public void ALargeCapture_IsBoxFilteredDown_ToMaxSize_AndKeepsItsMeanInk()
    {
        CpuLayerSurface page = WhitePage(200, 200);
        page.Fill(new PixelRect(0, 0, 100, 200), Black); // left half black
        TipMask tip = Tip(null, page, new TipFromSelectionOptions(MaxSize: 50));

        Assert.Equal(50, tip.Width);
        Assert.Equal(255, At(tip, 10, 25));
        Assert.Equal(0, At(tip, 40, 25));
        double mean = tip.Alpha.ToArray().Average(v => v / 255.0);
        Assert.Equal(0.5, mean, 0.01);
    }

    [Fact]
    public void ASmallCapture_IsNeverScaledUp()
    {
        CpuLayerSurface page = WhitePage(20, 20);
        page.Fill(new PixelRect(0, 0, 20, 20), Black);
        Assert.Equal(20, Tip(null, page, new TipFromSelectionOptions(MaxSize: 512)).Width);
    }

    [Fact]
    public void MaxSize_IsClampedToTheAllowedRange()
    {
        CpuLayerSurface page = WhitePage(30, 30);
        page.Fill(new PixelRect(0, 0, 30, 30), Black);
        Assert.Equal(BrushFromSelection.MinMaxSize, Tip(null, page, new TipFromSelectionOptions(MaxSize: 1)).Width); // 1 is clamped up to 8, and 30 > 8
    }

    [Fact]
    public void BoxDownscale_OfAConstantAndOfAFourCellBlock()
    {
        Assert.All(BrushFromSelection.BoxDownscale(Enumerable.Repeat((byte)77, 36).ToArray(), 6, 6, 4, 4), v => Assert.Equal(77, v));
        Assert.Equal([100], BrushFromSelection.BoxDownscale(new byte[] { 0, 200, 200, 0 }, 2, 2, 1, 1));
    }

    [Fact]
    public void BoxDownscale_WithANonIntegerRatio_PreservesTheMean()
    {
        var rng = new Random(7);
        var src = new byte[50 * 50];
        rng.NextBytes(src);
        byte[] dst = BrushFromSelection.BoxDownscale(src, 50, 50, 33, 33);
        Assert.Equal(src.Average(v => (double)v), dst.Average(v => (double)v), 1.5);
    }

    // ---------- failures ----------

    [Fact]
    public void AnEmptySelection_IsAnError_NotAnException()
    {
        CpuLayerSurface page = WhitePage(10, 10);
        TipFromSelectionResult r = BrushFromSelection.Create(SelectionMask.Empty(10, 10), page, SurfaceRowOrder.TopFirst, new TipFromSelectionOptions());
        Assert.False(r.Succeeded);
        Assert.NotNull(r.Error);
    }

    [Fact]
    public void AllPaperSelection_GivesNoInk_AnError()
    {
        TipFromSelectionResult r = BrushFromSelection.Create(null, WhitePage(10, 10), SurfaceRowOrder.TopFirst, new TipFromSelectionOptions());
        Assert.False(r.Succeeded);
    }

    [Fact]
    public void ASelectionOfAnotherSize_IsAnError()
    {
        TipFromSelectionResult r = BrushFromSelection.Create(SelectionMask.All(9, 10), WhitePage(10, 10), SurfaceRowOrder.TopFirst, new TipFromSelectionOptions());
        Assert.False(r.Succeeded);
    }

    // ---------- the GPU row order ----------

    [Fact]
    public void ABottomFirstSurface_GivesTheSameTipAsATopFirstOne()
    {
        CpuLayerSurface page = WhitePage(24, 16);
        page.Fill(new PixelRect(3, 2, 8, 5), Black);                              // asymmetric on purpose
        page.Fill(new PixelRect(15, 9, 4, 4), new Vector4(0.2f, 0.4f, 0.8f, 1f));
        SelectionMask selection = SelectionShapes.Rectangle(24, 16, 2, 1, 20, 14);

        TipMask top = Tip(selection, page);
        TipMask bottom = Tip(selection, new BottomFirstSurface(page), order: SurfaceRowOrder.BottomFirst);
        Assert.Equal(top.ToArray(), bottom.ToArray());
    }

    // ---------- using the tip ----------

    [Fact]
    public void Apply_SwitchesToAnImageTip_AndMatchesTheDiameter()
    {
        CpuLayerSurface page = WhitePage(20, 20);
        page.Fill(new PixelRect(0, 0, 20, 20), Black);
        var brush = new BrushSettings { Diameter = 50f };
        TipMask tip = Tip(null, page);

        BrushFromSelection.Apply(brush, tip);
        Assert.Equal(TipKind.Image, brush.Get<TipShape>().Kind);
        Assert.Same(tip, brush.Get<TipShape>().Image);
        Assert.Equal(20f, brush.Diameter);

        brush.Diameter = 99f;
        BrushFromSelection.Apply(brush, tip, matchSize: false);
        Assert.Equal(99f, brush.Diameter);
    }

    [Fact]
    public void OneStampAtTheNativeSize_ReproducesTheCapturedAlphaPixelForPixel()
    {
        CpuLayerSurface page = WhitePage(24, 24);
        page.Fill(new PixelRect(4, 6, 10, 3), Black);
        page.Fill(new PixelRect(8, 12, 3, 8), new Vector4(0.5f, 0.5f, 0.5f, 1f));
        TipMask tip = Tip(null, page);

        var brush = new BrushSettings { Color = new Vector4(0f, 0f, 0f, 1f) };
        BrushFromSelection.Apply(brush, tip);
        var raster = new CpuStrokeRaster(30, 30);
        raster.Draw(brush, [new Dab(new Vector2(15f, 15f), tip.Width)]); // the tip occupies x, y = 3..26

        for (int y = 0; y < tip.Height; y++)
        {
            for (int x = 0; x < tip.Width; x++)
                Assert.Equal(At(tip, x, y) / 255f, raster[x + 3, y + 3], 1.5f / 255f);
        }
        Assert.Equal(0f, raster[2, 15]);
    }

    [Fact]
    public void TheTipSurvivesAPresetRoundTrip_ByteForByte()
    {
        CpuLayerSurface page = WhitePage(16, 12);
        page.Fill(new PixelRect(2, 2, 9, 5), Black);
        TipMask tip = Tip(null, page);
        var brush = new BrushSettings();
        BrushFromSelection.Apply(brush, tip);

        PresetLoadResult loaded = PresetJson.Read(PresetJson.Write(new BrushPreset("FromSelection", "Test", brush)));
        TipMask? back = loaded.Preset.Brush.Get<TipShape>().Image;
        Assert.NotNull(back);
        Assert.Equal(tip.Width, back!.Width);
        Assert.Equal(tip.ToArray(), back.ToArray());
        Assert.Equal(TipKind.Image, loaded.Preset.Brush.Get<TipShape>().Kind);
    }
}

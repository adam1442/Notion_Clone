using System.Numerics;
using System.Text;
using PaintApp.Core.Artboards;
using PaintApp.Core.Documents;
using PaintApp.Core.Export;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 25: export. CPU only. Random data comes from <c>new Random(seed)</c>, so every run is identical.</summary>
public class ExportTests
{
    private static readonly Vector4 Red = new(1f, 0f, 0f, 1f);

    private static (PaintDocument Doc, ArtboardEditor Ed, Layer Base) NewDoc(int w = 40, int h = 30)
    {
        var tree = new LayerTree();
        var history = new UndoStack();
        var size = new CanvasSize(w, h);
        var factory = new CpuLayerSurfaceFactory();
        var layers = new LayerTreeEditor(tree, history, factory, size);
        Layer baseLayer = layers.AddLayer(name: "Base");
        history.Clear();
        var doc = new PaintDocument(size, tree) { ActiveNodeId = baseLayer.Id };
        return (doc, new ArtboardEditor(doc, history, factory), baseLayer);
    }

    private static byte[] RandomRgba(int w, int h, int seed)
    {
        var rng = new Random(seed);
        var data = new byte[w * h * 4];
        rng.NextBytes(data);
        return data;
    }

    // ---------- CRC ----------

    [Fact]
    public void Crc32_MatchesTheKnownCheckValue() =>
        Assert.Equal(0xCBF43926u, Crc32.Compute(Encoding.ASCII.GetBytes("123456789")));

    [Fact]
    public void Crc32_OfNothing_IsZero_AndUpdateIsIncremental()
    {
        Assert.Equal(0u, Crc32.Compute([]));
        byte[] data = RandomRgba(7, 3, 1);
        uint whole = Crc32.Compute(data);
        uint parts = Crc32.Finish(Crc32.Update(Crc32.Update(Crc32.Initial, data.AsSpan(0, 20)), data.AsSpan(20)));
        Assert.Equal(whole, parts);
    }

    // ---------- PNG ----------

    [Theory]
    [InlineData(PngFilterMode.None)]
    [InlineData(PngFilterMode.Adaptive)]
    public void Png_RoundTrip_IsLossless(PngFilterMode filter)
    {
        byte[] rgba = RandomRgba(37, 23, 42);
        byte[] png = PngEncoder.Encode(37, 23, rgba, new PngOptions(filter, Dpi: 300));
        DecodedImage back = PngDecoder.Decode(png);
        Assert.Equal((37, 23), (back.Width, back.Height));
        Assert.Equal(rgba, back.Rgba);
        Assert.Equal(300, back.Dpi);
    }

    [Fact]
    public void Png_StartsWithSignature_IHDR_AndEndsWithIEND()
    {
        byte[] png = PngEncoder.Encode(2, 2, new byte[16]);
        Assert.True(png.AsSpan(0, 8).SequenceEqual(PngEncoder.Signature));
        Assert.Equal("IHDR", Encoding.ASCII.GetString(png, 12, 4));
        Assert.Equal("IEND", Encoding.ASCII.GetString(png, png.Length - 8, 4));
    }

    [Fact]
    public void Png_AdaptiveFilter_CompressesASmoothGradientBetterThanNone()
    {
        const int w = 128, h = 64;
        var rgba = new byte[w * h * 4];
        for (int y = 0; y < h; y++)
            for (int x = 0; x < w; x++)
            {
                int i = (y * w + x) * 4;
                rgba[i] = (byte)(x * 2);
                rgba[i + 1] = (byte)(y * 4);
                rgba[i + 2] = (byte)(x + y);
                rgba[i + 3] = 255;
            }

        int none = PngEncoder.Encode(w, h, rgba, new PngOptions(PngFilterMode.None)).Length;
        int adaptive = PngEncoder.Encode(w, h, rgba, new PngOptions(PngFilterMode.Adaptive)).Length;
        Assert.True(adaptive < none, $"adaptive {adaptive} should be smaller than none {none}");
    }

    [Fact]
    public void Png_Paeth_FollowsTheSpecificationTieOrder()
    {
        Assert.Equal(10, PngFilters.Paeth(10, 10, 10));
        Assert.Equal(9, PngFilters.Paeth(5, 9, 5));   // p = 9: b is exact (pb = 0)
        Assert.Equal(7, PngFilters.Paeth(7, 7, 20));  // p = -6: pa = pb = 13, pc = 26 → a wins the tie
    }

    [Fact]
    public void Png_Encode_RejectsBadInput()
    {
        Assert.Throws<ArgumentException>(() => PngEncoder.Encode(2, 2, new byte[15]));
        Assert.Throws<ArgumentOutOfRangeException>(() => PngEncoder.Encode(0, 2, []));
    }

    [Fact]
    public void Png_Decode_DetectsCorruption()
    {
        byte[] png = PngEncoder.Encode(8, 8, RandomRgba(8, 8, 3));
        byte[] flipped = (byte[])png.Clone();
        flipped[40] ^= 0xFF; // inside IDAT data (CRC no longer matches)
        Assert.Throws<PngFormatException>(() => PngDecoder.Decode(flipped));
        Assert.Throws<PngFormatException>(() => PngDecoder.Decode(png.AsSpan(0, png.Length - 5)));
        Assert.Throws<PngFormatException>(() => PngDecoder.Decode(new byte[] { 1, 2, 3 }));
    }

    // ---------- naming ----------

    [Theory]
    [InlineData("Poster: A/B", "Poster_ A_B")]
    [InlineData("  name. . ", "name")]
    [InlineData("", "artboard")]
    [InlineData("con", "_con")]
    [InlineData("a?b*c", "a_b_c")]
    public void Naming_Sanitize(string input, string expected) => Assert.Equal(expected, ExportNaming.Sanitize(input));

    [Fact]
    public void Naming_Unique_AddsCounters_CaseInsensitive()
    {
        var taken = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        Assert.Equal("Cover.png", ExportNaming.Unique("Cover", "png", taken));
        Assert.Equal("cover-2.png", ExportNaming.Unique("cover", ".png", taken));
        Assert.Equal("Cover-3.png", ExportNaming.Unique("Cover", ".png", taken));
    }

    [Fact]
    public void Naming_LongNames_AreTruncated() =>
        Assert.True(ExportNaming.Sanitize(new string('x', 500)).Length <= ExportNaming.MaxBaseLength);

    // ---------- scaling ----------

    [Fact]
    public void Scaler_Downscale2x_AveragesAFourPixelBlock()
    {
        byte[] src = [0, 0, 0, 255, 255, 255, 255, 255, 255, 255, 255, 255, 0, 0, 0, 255];
        byte[] one = ImageScaler.Scale(src, 2, 2, 1, 1);
        Assert.InRange(one[0], 127, 128);
        Assert.Equal(255, one[3]);
    }

    [Fact]
    public void Scaler_DoesNotBleedTheColorOfTransparentPixels()
    {
        // left pixel: opaque red; right pixel: fully transparent but "green" (junk color that must not leak)
        byte[] src = [255, 0, 0, 255, 0, 255, 0, 0];
        byte[] one = ImageScaler.Scale(src, 2, 1, 1, 1);
        Assert.Equal(255, one[0]);
        Assert.Equal(0, one[1]);
        Assert.InRange(one[3], 127, 128);
    }

    [Fact]
    public void Scaler_SameSize_IsACopy()
    {
        byte[] src = RandomRgba(5, 4, 9);
        byte[] copy = ImageScaler.Scale(src, 5, 4, 5, 4);
        Assert.Equal(src, copy);
        Assert.NotSame(src, copy);
    }

    [Fact]
    public void Scaler_Upscale_KeepsAFlatColorFlat_AndEdgesOpaque()
    {
        byte[] src = [10, 20, 30, 255, 10, 20, 30, 255, 10, 20, 30, 255, 10, 20, 30, 255];
        byte[] big = ImageScaler.Scale(src, 2, 2, 7, 5);
        for (int i = 0; i < big.Length; i += 4) Assert.Equal(new byte[] { 10, 20, 30, 255 }, big.AsSpan(i, 4).ToArray());
    }

    // ---------- service ----------

    [Fact]
    public void Render_ArtboardOnly_CropsToTheBoard_AndScales()
    {
        (PaintDocument doc, ArtboardEditor ed, Layer baseLayer) = NewDoc();
        Artboard board = ed.Add(new PixelRect(10, 5, 20, 10), "Board", ArtboardBackground.White)!;
        Assert.NotNull(board);

        ExportImage same = ExportService.Render(doc, board, new ExportOptions());
        Assert.Equal((20, 10), (same.Width, same.Height));
        Assert.Equal(new byte[] { 255, 255, 255, 255 }, same.Rgba.AsSpan(0, 4).ToArray());

        ExportImage twice = ExportService.Render(doc, board, new ExportOptions(Scale: 2f));
        Assert.Equal((40, 20), (twice.Width, twice.Height));
        Assert.Equal(40 * 20 * 4, twice.Rgba.Length);
        Assert.NotNull(baseLayer);
    }

    [Fact]
    public void Render_Matte_FlattensTransparentToOpaque()
    {
        (PaintDocument doc, ArtboardEditor ed, _) = NewDoc();
        Artboard board = ed.Add(new PixelRect(0, 0, 4, 4), "T", ArtboardBackground.Transparent)!;

        ExportImage keep = ExportService.Render(doc, board, new ExportOptions());
        Assert.Equal(0, keep.Rgba[3]);

        ExportImage flat = ExportService.Render(doc, board, new ExportOptions(Matte: new ArtboardBackground(10, 20, 30, 0)));
        Assert.Equal(new byte[] { 10, 20, 30, 255 }, flat.Rgba.AsSpan(0, 4).ToArray());
    }

    [Fact]
    public void Render_RejectsAbsurdScales_AndHugeOutput()
    {
        (PaintDocument doc, ArtboardEditor ed, _) = NewDoc();
        Artboard board = ed.Add(new PixelRect(0, 0, 8, 8), "B")!;
        Assert.Throws<ArgumentOutOfRangeException>(() => ExportService.Render(doc, board, new ExportOptions(Scale: 0f)));
        Assert.Throws<ArgumentOutOfRangeException>(() => ExportService.Render(doc, board, new ExportOptions(Scale: float.NaN)));
        Assert.Throws<ArgumentOutOfRangeException>(() => ExportService.Render(doc, board, new ExportOptions(Scale: 100f)));
        Assert.Throws<ArgumentOutOfRangeException>(() => ExportService.Render(doc, board, new ExportOptions(Dpi: -1)));
    }

    [Fact]
    public void ExportAll_WritesOnePngPerVisibleBoard_WithUniqueNames()
    {
        (PaintDocument doc, ArtboardEditor ed, _) = NewDoc(64, 32);
        ed.Add(new PixelRect(0, 0, 16, 16), "Cover", ArtboardBackground.White);
        ed.Add(new PixelRect(16, 0, 16, 16), "cover", new ArtboardBackground(255, 0, 0, 255));
        Artboard hidden = ed.Add(new PixelRect(32, 0, 16, 16), "Hidden")!;
        hidden.Group.Visible = false;

        var written = new Dictionary<string, byte[]>();
        ExportReport report = ExportService.ExportAll(doc, new ExportOptions(Dpi: 144), (name, bytes) => written[name] = bytes);

        Assert.Equal(["Cover.png", "cover-2.png"], report.Files.Select(f => f.FileName).ToArray());
        Assert.Equal(["Hidden"], report.Skipped);
        Assert.Equal(2, written.Count);
        DecodedImage second = PngDecoder.Decode(written["cover-2.png"]);
        Assert.Equal(new byte[] { 255, 0, 0, 255 }, second.Rgba.AsSpan(0, 4).ToArray());
        Assert.Equal(144, second.Dpi);
    }

    [Fact]
    public void ExportAll_IncludeHidden_WhenAsked_AndReportsProgress()
    {
        (PaintDocument doc, ArtboardEditor ed, _) = NewDoc(64, 32);
        ed.Add(new PixelRect(0, 0, 8, 8), "A");
        Artboard b = ed.Add(new PixelRect(8, 0, 8, 8), "B")!;
        b.Group.Visible = false;

        var values = new List<double>();
        int count = 0;
        ExportReport report = ExportService.ExportAll(doc, new ExportOptions(SkipHidden: false), (_, _) => count++, new SyncProgress(values.Add));
        Assert.Equal(2, count);
        Assert.Empty(report.Skipped);
        Assert.Equal([0.5, 1.0], values);
    }

    private sealed class SyncProgress(Action<double> onReport) : IProgress<double>
    {
        public void Report(double value) => onReport(value);
    }

    [Fact]
    public void Render_PaintedPixels_AppearInTheExport_AsOnCanvasIncludesLooseLayers()
    {
        (PaintDocument doc, ArtboardEditor ed, Layer baseLayer) = NewDoc();
        ((CpuLayerSurface)baseLayer.Surface).SetPixel(12, 7, Red);
        Artboard board = ed.Add(new PixelRect(10, 5, 8, 8), "B", ArtboardBackground.Transparent)!;

        ExportImage only = ExportService.Render(doc, board, new ExportOptions(Scope: ExportScope.ArtboardOnly));
        ExportImage onCanvas = ExportService.Render(doc, board, new ExportOptions(Scope: ExportScope.AsOnCanvas));
        int i = (2 * 8 + 2) * 4;
        Assert.Equal(0, only.Rgba[i + 3]);
        Assert.Equal(new byte[] { 255, 0, 0, 255 }, onCanvas.Rgba.AsSpan(i, 4).ToArray());
    }
}

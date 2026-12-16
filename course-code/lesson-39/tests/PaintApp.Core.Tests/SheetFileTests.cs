using System.Buffers.Binary;
using System.Numerics;
using PaintApp.Core.Export;
using PaintApp.Core.Geometry;
using PaintApp.Core.Infinite;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 36b: the <c>.paintsheet</c> file — sparse, checked, all-or-nothing.</summary>
public class SheetFileTests
{
    // Byte offsets of the format documented on SheetFile.
    private const int TileSizeAt = 8;
    private const int FrameFlagAt = 12;
    private const int ZoomAt = 29;
    private const int CountAt = 41;
    private const int FirstTileAt = 45;

    private static InfiniteCanvas SmallCanvas()
    {
        var canvas = new InfiniteCanvas();
        canvas.Surface.Fill(new PixelRect(-130, -5, 20, 10), new Vector4(0.9f, 0.2f, 0.1f, 1f));
        canvas.Surface.SetPixel(-1, -1, new Vector4(0f, 0f, 0.5f, 0.5f));
        canvas.Frame = new PixelRect(-40, -30, 200, 100);
        canvas.Camera.Zoom = 2.5f;
        canvas.Camera.Offset = new Vector2(-123.5f, 77f);
        return canvas;
    }

    /// <summary>Recomputes the trailer so that a test can damage ONE inner field and still reach the inner check.</summary>
    private static byte[] Resign(byte[] bytes)
    {
        uint crc = Crc32.Compute(bytes.AsSpan(0, bytes.Length - 4));
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(bytes.Length - 4), crc);
        return bytes;
    }

    private static SheetFormatException Refused(byte[] bytes) => Assert.Throws<SheetFormatException>(() => SheetFile.Read(bytes));

    [Fact]
    public void PixelsFrameAndViewComeBackExactly()
    {
        InfiniteCanvas canvas = SmallCanvas();
        SheetData back = SheetFile.Read(SheetFile.Write(canvas));
        PixelRect all = new(-256, -128, 512, 256);
        Assert.Equal(canvas.Surface.ReadPixels(all), back.Surface.ReadPixels(all));
        Assert.Equal(canvas.Surface.AllocatedTiles, back.Surface.AllocatedTiles);
        Assert.Equal(canvas.Frame, back.Frame);
        Assert.Equal(2.5f, back.Zoom);
        Assert.Equal(new Vector2(-123.5f, 77f), back.Offset);
    }

    [Fact]
    public void AnEmptySheetWithoutFrameRoundTrips()
    {
        SheetData back = SheetFile.Read(SheetFile.Write(new InfiniteCanvas()));
        Assert.Equal(0, back.Surface.AllocatedTiles);
        Assert.Null(back.Frame);
        Assert.Equal(1f, back.Zoom);
    }

    [Fact]
    public void OnlyAllocatedTilesAreWrittenSoTheFileFollowsThePaintNotTheDistance()
    {
        var canvas = new InfiniteCanvas();
        canvas.Surface.SetPixel(0, 0, new Vector4(0, 0, 0, 1));
        canvas.Surface.SetPixel(4_000_000, -4_000_000, new Vector4(0, 0, 0, 1));
        byte[] file = SheetFile.Write(canvas);
        Assert.Equal(2u, BinaryPrimitives.ReadUInt32LittleEndian(file.AsSpan(CountAt)));
        Assert.True(file.Length < 1500, $"a two-pixel sheet took {file.Length} bytes");
        Assert.Equal(1f, SheetFile.Read(file).Surface.Pixel(4_000_000, -4_000_000).W);
    }

    [Fact]
    public void TheSameSheetGivesTheSameBytes() =>
        Assert.Equal(SheetFile.Write(SmallCanvas()), SheetFile.Write(SmallCanvas()));

    [Fact]
    public void AFileThatIsNotASheetIsRefusedWithAClearMessage()
    {
        byte[] file = SheetFile.Write(SmallCanvas());
        file[0] = (byte)'X';
        Assert.Contains("signature", Refused(Resign(file)).Message);
        Assert.Contains("too short", Refused([1, 2, 3]).Message);
    }

    [Fact]
    public void ANewerVersionIsRefusedAndSaysSo()
    {
        byte[] file = SheetFile.Write(SmallCanvas());
        file[4] = 2;
        Assert.Contains("newer", Refused(Resign(file)).Message);
        file[4] = 0;
        Refused(Resign(file));
    }

    [Fact]
    public void EveryTruncationIsAFormatErrorAndNothingElse()
    {
        byte[] file = SheetFile.Write(SmallCanvas());
        for (int length = 0; length < file.Length; length++) Refused(file[..length]);
    }

    [Fact]
    public void FlippingAnySingleByteIsDetected()
    {
        byte[] file = SheetFile.Write(SmallCanvas());
        for (int i = 0; i < file.Length; i++)
        {
            byte[] damaged = (byte[])file.Clone();
            damaged[i] ^= 0x01;
            Refused(damaged);
        }
    }

    [Fact]
    public void AWrongTileChecksumIsFoundEvenWhenTheTrailerIsValid()
    {
        byte[] file = SheetFile.Write(SmallCanvas());
        file[FirstTileAt + 12] ^= 0xFF;                       // the tile's own CRC field
        Assert.Contains("checksum", Refused(Resign(file)).Message);
    }

    [Fact]
    public void ATileOutsideTheLimitsIsRefused()
    {
        byte[] file = SheetFile.Write(SmallCanvas());
        BinaryPrimitives.WriteInt32LittleEndian(file.AsSpan(FirstTileAt), int.MaxValue / 2);
        Assert.Contains("outside the limits", Refused(Resign(file)).Message);
    }

    [Fact]
    public void ADuplicateTileIsRefused()
    {
        var canvas = new InfiniteCanvas();
        canvas.Surface.SetPixel(0, 0, new Vector4(0, 0, 0, 1));
        canvas.Surface.SetPixel(130, 0, new Vector4(0, 0, 0, 1));         // tiles (0,0) and (1,0)
        byte[] file = SheetFile.Write(canvas);
        int second = FirstTileAt + 16 + (int)BinaryPrimitives.ReadUInt32LittleEndian(file.AsSpan(FirstTileAt + 8));
        BinaryPrimitives.WriteInt32LittleEndian(file.AsSpan(second), 0);   // second tile also claims tx = 0
        Assert.Contains("twice", Refused(Resign(file)).Message);
    }

    [Fact]
    public void ATileThatUnpacksToMoreOrFewerBytesThanATileIsRefused()
    {
        // Found by mutation S3 (the "longer than a tile" check could be deleted without any test noticing): build the files by hand.
        var canvas = new InfiniteCanvas();
        canvas.Surface.SetPixel(0, 0, new Vector4(0, 0, 0, 1));
        byte[] file = SheetFile.Write(canvas);
        const int TileBytes = 128 * 128 * 4;

        byte[] WithRawLength(int rawLength)
        {
            using var ms = new MemoryStream();
            using (var deflate = new System.IO.Compression.DeflateStream(ms, System.IO.Compression.CompressionLevel.Fastest, leaveOpen: true)) deflate.Write(new byte[rawLength]);
            byte[] packed = ms.ToArray();
            var rebuilt = new byte[FirstTileAt + 16 + packed.Length + 4];
            Array.Copy(file, rebuilt, FirstTileAt + 16);
            BinaryPrimitives.WriteUInt32LittleEndian(rebuilt.AsSpan(FirstTileAt + 8), (uint)packed.Length);
            packed.CopyTo(rebuilt, FirstTileAt + 16);
            return Resign(rebuilt);
        }

        Assert.Contains("longer", Refused(WithRawLength(TileBytes + 10)).Message);
        Assert.Contains("shorter", Refused(WithRawLength(TileBytes - 10)).Message);
    }

    [Fact]
    public void ALyingTileCountIsRefusedBeforeAnythingIsAllocated()
    {
        byte[] file = SheetFile.Write(SmallCanvas());
        BinaryPrimitives.WriteUInt32LittleEndian(file.AsSpan(CountAt), uint.MaxValue);
        Assert.Contains("room for", Refused(Resign(file)).Message);
    }

    [Fact]
    public void ABadTileSizeFrameFlagOrViewIsRefused()
    {
        byte[] a = SheetFile.Write(SmallCanvas());
        BinaryPrimitives.WriteInt32LittleEndian(a.AsSpan(TileSizeAt), 100);
        Assert.Contains("Tile size", Refused(Resign(a)).Message);

        byte[] b = SheetFile.Write(SmallCanvas());
        b[FrameFlagAt] = 7;
        Assert.Contains("frame flag", Refused(Resign(b)).Message);

        byte[] c = SheetFile.Write(SmallCanvas());
        BinaryPrimitives.WriteSingleLittleEndian(c.AsSpan(ZoomAt), float.NaN);
        Assert.Contains("camera", Refused(Resign(c)).Message);
    }

    [Fact]
    public void SaveReplacesAnExistingFileAndLeavesNoTemporaryFile()
    {
        string dir = Directory.CreateTempSubdirectory("sheet").FullName;
        try
        {
            string path = Path.Combine(dir, "a" + SheetFile.Extension);
            File.WriteAllText(path, "old");
            InfiniteCanvas canvas = SmallCanvas();
            SheetFile.Save(canvas, path);
            Assert.Equal([path], Directory.GetFiles(dir));
            Assert.Equal(canvas.Surface.AllocatedTiles, SheetFile.Open(path).Surface.AllocatedTiles);
            Assert.Throws<FileNotFoundException>(() => SheetFile.Open(Path.Combine(dir, "missing")));
        }
        finally
        {
            Directory.Delete(dir, recursive: true);
        }
    }

    [Fact]
    public void LoadReplacesTheSheetClearsTheHistoryAndRaisesInvalidated()
    {
        var source = SmallCanvas();
        var target = new InfiniteCanvas();
        var viewport = new Vector2(400f, 300f);
        StrokePoint[] pts = [.. Enumerable.Range(0, 10).Select(i => new StrokePoint(new Vector2(20f + i * 8f, 50f), 1f))];
        target.BeginStroke(new Brushes.BrushSettings { Diameter = 10f, Color = new Vector4(0, 0, 0, 1) }, pts[0], viewport, 1);
        target.ExtendStroke(pts.Skip(1));
        target.EndStroke();
        Assert.Equal(1, target.History.UndoCount);

        int raised = 0;
        target.Invalidated += () => raised++;
        target.Load(SheetFile.Read(SheetFile.Write(source)));

        Assert.Equal(1, raised);
        Assert.Equal(0, target.History.UndoCount);
        Assert.Equal(source.Frame, target.Frame);
        Assert.Equal(2.5f, target.Camera.Zoom);
        Assert.Equal(source.ContentBounds(), target.ContentBounds());
    }

    [Fact]
    public void LoadDuringAStrokeIsRefusedAndChangesNothing()
    {
        var canvas = new InfiniteCanvas();
        var viewport = new Vector2(400f, 300f);
        canvas.BeginStroke(new Brushes.BrushSettings { Diameter = 10f, Color = new Vector4(0, 0, 0, 1) }, new StrokePoint(new Vector2(50f, 50f), 1f), viewport, 1);
        Assert.Throws<InvalidOperationException>(() => canvas.Load(SheetFile.Read(SheetFile.Write(SmallCanvas()))));
        Assert.True(canvas.IsStroking);
        canvas.CancelStroke();
    }

    [Fact]
    public void AFailedReadNeverTouchesTheOpenSheet()
    {
        InfiniteCanvas canvas = SmallCanvas();
        PixelRect content = canvas.ContentBounds();
        byte[] before = canvas.Surface.ReadPixels(content);
        byte[] damaged = SheetFile.Write(SmallCanvas());
        damaged[^10] ^= 0x10;
        Assert.Throws<SheetFormatException>(() => canvas.Load(SheetFile.Read(damaged)));
        Assert.Equal(before, canvas.Surface.ReadPixels(content));
    }
}

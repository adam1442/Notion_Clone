using System.IO.Compression;
using System.Numerics;
using System.Text;
using System.Text.Json.Nodes;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 36c: .paintdoc version 3 — pixels stored as the non-empty 256-px tiles.</summary>
public sealed class SparseDocumentTests
{
    private static readonly CanvasSize Size = new(600, 450);   // file grid 3 × 2; the last column is 88 px wide, the last row 194 px high
    private static readonly PixelRect All = new(0, 0, Size.Width, Size.Height);

    // ---------- helpers ----------

    /// <summary>Pixels with alpha ≥ 1 everywhere (so no tile of them can be "empty") and a seed-dependent look.</summary>
    private static byte[] Pattern(PixelRect r, int seed)
    {
        var rng = new Random(seed);
        var bytes = new byte[r.Width * r.Height * 4];
        for (int i = 0; i < bytes.Length; i += 4)
        {
            byte a = (byte)rng.Next(1, 256);
            bytes[i] = (byte)rng.Next(0, a + 1);
            bytes[i + 1] = (byte)rng.Next(0, a + 1);
            bytes[i + 2] = (byte)rng.Next(0, a + 1);
            bytes[i + 3] = a;
        }

        return bytes;
    }

    private static void Paint(ILayerSurface surface, PixelRect r, int seed) => surface.WritePixels(r, Pattern(r, seed));

    /// <summary>Paper (two spots: tile (0,0) and the clipped corner tile (2,1)) / Group { Ink (one spot on the corner where four tiles meet) }.</summary>
    private static PaintDocument MakeDoc(ILayerSurfaceFactory factory, bool withMask = false)
    {
        var tree = new LayerTree();
        var editor = new LayerTreeEditor(tree, new UndoStack(), factory, Size);
        Layer paper = editor.AddLayer(name: "Paper");
        Paint(paper.Surface, new PixelRect(5, 5, 40, 30), 1);
        Paint(paper.Surface, new PixelRect(Size.Width - 10, Size.Height - 10, 10, 10), 2);
        LayerGroup group = editor.AddGroup(name: "Group");
        Layer ink = editor.AddLayer(group, name: "Ink");
        Paint(ink.Surface, new PixelRect(250, 250, 20, 20), 3);
        if (withMask) Paint(editor.AddMask(ink)!.Surface, new PixelRect(100, 100, 50, 50), 4);
        return new PaintDocument(Size, tree);
    }

    private static byte[] Save(PaintDocument doc, PixelStorage storage = PixelStorage.Sparse, SurfaceRowOrder order = SurfaceRowOrder.TopFirst)
    {
        using var ms = new MemoryStream();
        DocumentWriter.Write(DocumentSnapshot.Capture(doc, order, storage), ms);
        return ms.ToArray();
    }

    private static DocumentLoadResult Load(byte[] file, ILayerSurfaceFactory? factory = null, LoadOptions? options = null) =>
        DocumentReader.Read(new MemoryStream(file), factory ?? new CpuLayerSurfaceFactory(), options);

    private static byte[] Rewrite(byte[] file, Func<string, byte[], byte[]> edit)
    {
        using var source = new MemoryStream(file);
        using var zin = new ZipArchive(source, ZipArchiveMode.Read);
        using var target = new MemoryStream();
        using (var zout = new ZipArchive(target, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (ZipArchiveEntry entry in zin.Entries)
            {
                byte[] data;
                using (Stream s = entry.Open())
                {
                    using var copy = new MemoryStream();
                    s.CopyTo(copy);
                    data = copy.ToArray();
                }

                using Stream o = zout.CreateEntry(entry.FullName, CompressionLevel.Fastest).Open();
                o.Write(edit(entry.FullName, data));
            }
        }

        return target.ToArray();
    }

    private static byte[] EditManifest(byte[] file, Action<JsonObject> edit) => Rewrite(file, (name, data) =>
    {
        if (name != DocumentFormat.ManifestEntry) return data;
        JsonObject manifest = JsonNode.Parse(data)!.AsObject();
        edit(manifest);
        return Encoding.UTF8.GetBytes(manifest.ToJsonString());
    });

    private static JsonObject Manifest(byte[] file)
    {
        using var zip = new ZipArchive(new MemoryStream(file), ZipArchiveMode.Read);
        using Stream s = zip.GetEntry(DocumentFormat.ManifestEntry)!.Open();
        return JsonNode.Parse(s)!.AsObject();
    }

    private static JsonObject PaperPixels(JsonObject manifest) => manifest["nodes"]![0]!["pixels"]!.AsObject();

    private static byte[] FlipEntry(byte[] file, string entryName) => Rewrite(file, (name, data) =>
    {
        if (name != entryName) return data;
        var copy = (byte[])data.Clone();
        copy[copy.Length / 2] ^= 0x5A;
        return copy;
    });

    private static void AssertSameDocument(PaintDocument a, PaintDocument b)
    {
        ILayerNode[] na = [.. a.Tree.Nodes()];
        ILayerNode[] nb = [.. b.Tree.Nodes()];
        Assert.Equal(na.Length, nb.Length);
        for (int i = 0; i < na.Length; i++)
        {
            Assert.Equal(na[i].Id, nb[i].Id);
            Assert.Equal(na[i].Name, nb[i].Name);
            if (na[i] is Layer la) Assert.Equal(la.Surface.ReadPixels(All), ((Layer)nb[i]).Surface.ReadPixels(All));
            Assert.Equal(na[i].Mask is null, nb[i].Mask is null);
            if (na[i].Mask is { } ma) Assert.Equal(ma.Surface.ReadPixels(All), nb[i].Mask!.Surface.ReadPixels(All));
        }
    }

    /// <summary>A surface that returns rows bottom-first, like the GPU one. Only whole-surface reads and writes are used with it.</summary>
    private sealed class BottomFirstSurface(CpuLayerSurface inner) : ILayerSurface
    {
        public int Width => inner.Width;

        public int Height => inner.Height;

        public byte[] ReadPixels(PixelRect rect) => PixelRows.FlipVertical(inner.ReadPixels(rect), rect.Width, rect.Height);

        public void WritePixels(PixelRect rect, byte[] rgba) => inner.WritePixels(rect, PixelRows.FlipVertical(rgba, rect.Width, rect.Height));
    }

    private sealed class BottomFirstFactory : ILayerSurfaceFactory
    {
        public ILayerSurface Create(int width, int height) => new BottomFirstSurface(new CpuLayerSurface(width, height));
    }

    // ---------- capture ----------

    [Fact]
    public void Capture_KeepsOnlyTheNonEmptyTiles_InRowOrder()
    {
        var surface = new TiledSurface(Size.Width, Size.Height);
        Paint(surface, new PixelRect(5, 5, 40, 30), 1);
        Paint(surface, new PixelRect(590, 440, 10, 10), 2);
        SparsePixels sparse = SparsePixels.Capture(surface, SurfaceRowOrder.TopFirst);
        Assert.Equal([(0, 0), (2, 1)], sparse.Tiles.Select(t => (t.Tx, t.Ty)));
    }

    [Fact]
    public void EdgeTiles_AreClipped_AndTheCornerPixelSurvives()
    {
        var surface = new CpuLayerSurface(Size.Width, Size.Height);
        Paint(surface, new PixelRect(599, 449, 1, 1), 9);
        SparsePixels sparse = SparsePixels.Capture(surface, SurfaceRowOrder.TopFirst);
        PixelTile tile = Assert.Single(sparse.Tiles);
        Assert.Equal((2, 1), (tile.Tx, tile.Ty));
        Assert.Equal(88 * 194 * 4, tile.Pixels.Length);                         // 600 − 512 = 88 wide, 450 − 256 = 194 high
        Assert.Equal(surface.ReadPixels(new PixelRect(599, 449, 1, 1)), sparse.ToDense().AsSpan(((449 * 600) + 599) * 4, 4).ToArray());
    }

    [Fact]
    public void AnAllocatedButEmptyTile_IsNotStored()
    {
        var surface = new TiledSurface(Size.Width, Size.Height);
        var spot = new PixelRect(20, 20, 30, 30);
        Paint(surface, spot, 1);
        surface.Fill(spot, new Vector4(0, 0, 0, 0));                            // erased: the tile may still own memory, but every byte is 0 again
        Assert.Empty(SparsePixels.Capture(surface, SurfaceRowOrder.TopFirst).Tiles);
    }

    [Fact]
    public void DenseAndTiledSurfaces_GiveTheSameTiles()
    {
        var dense = new CpuLayerSurface(Size.Width, Size.Height);
        var tiled = new TiledSurface(Size.Width, Size.Height);
        foreach (ILayerSurface s in new ILayerSurface[] { dense, tiled })
        {
            Paint(s, new PixelRect(250, 250, 20, 20), 3);
            Paint(s, new PixelRect(500, 10, 80, 40), 5);
        }

        SparsePixels a = SparsePixels.Capture(dense, SurfaceRowOrder.TopFirst);
        SparsePixels b = SparsePixels.Capture(tiled, SurfaceRowOrder.TopFirst);
        Assert.Equal(a.Tiles.Select(t => (t.Tx, t.Ty)), b.Tiles.Select(t => (t.Tx, t.Ty)));
        Assert.Equal(a.Pack(), b.Pack());
        Assert.Equal(5, a.Tiles.Count);   // four tiles around (256,256) + the one at the top right
    }

    [Theory]
    [InlineData(64)]
    [InlineData(512)]
    [InlineData(1024)]
    public void ATiledSurface_WithAnotherTileSize_GivesTheSameFileTiles(int memoryTileSize)
    {
        // A 512-px memory tile covers four file tiles (and a 1024 one all six), so the file grid must not depend on the memory grid.
        var tiled = new TiledSurface(Size.Width, Size.Height, memoryTileSize);
        var dense = new CpuLayerSurface(Size.Width, Size.Height);
        foreach (ILayerSurface s in new ILayerSurface[] { tiled, dense })
        {
            Paint(s, new PixelRect(300, 300, 10, 10), 6);
            Paint(s, new PixelRect(5, 5, 3, 3), 7);
        }

        SparsePixels a = SparsePixels.Capture(tiled, SurfaceRowOrder.TopFirst);
        SparsePixels b = SparsePixels.Capture(dense, SurfaceRowOrder.TopFirst);
        Assert.Equal([(0, 0), (1, 1)], a.Tiles.Select(t => (t.Tx, t.Ty)));
        Assert.Equal(b.Pack(), a.Pack());
    }

    [Fact]
    public void BottomFirstSurface_GivesTheTilesOfTheTopFirstImage()
    {
        var top = new CpuLayerSurface(Size.Width, Size.Height);
        Paint(top, new PixelRect(250, 250, 20, 20), 3);
        Paint(top, new PixelRect(0, 440, 10, 10), 4);
        var bottom = new BottomFirstSurface(new CpuLayerSurface(Size.Width, Size.Height));
        bottom.WritePixels(All, PixelRows.FlipVertical(top.ReadPixels(All), Size.Width, Size.Height));

        SparsePixels fromTop = SparsePixels.Capture(top, SurfaceRowOrder.TopFirst);
        SparsePixels fromBottom = SparsePixels.Capture(bottom, SurfaceRowOrder.BottomFirst);
        Assert.Equal(fromTop.Tiles.Select(t => (t.Tx, t.Ty)), fromBottom.Tiles.Select(t => (t.Tx, t.Ty)));
        Assert.Equal(fromTop.Pack(), fromBottom.Pack());
    }

    [Fact]
    public void HugeTiledSurface_WithOneSpot_GivesOneTile()
    {
        var surface = new TiledSurface(DocumentFormat.MaxSide, DocumentFormat.MaxSide);
        surface.Fill(new PixelRect(8000, 9000, 30, 30), new Vector4(1, 0, 0, 1));
        PixelTile tile = Assert.Single(SparsePixels.Capture(surface, SurfaceRowOrder.TopFirst).Tiles);
        Assert.Equal((31, 35), (tile.Tx, tile.Ty));
    }

    [Fact]
    public void PackUnpack_AndDenseConversions_AreInverses()
    {
        var surface = new CpuLayerSurface(Size.Width, Size.Height);
        Paint(surface, new PixelRect(100, 100, 300, 200), 11);
        SparsePixels sparse = SparsePixels.Capture(surface, SurfaceRowOrder.TopFirst);
        SparsePixels again = SparsePixels.Unpack([.. sparse.Tiles.Select(t => (t.Tx, t.Ty))], sparse.Pack(), Size.Width, Size.Height);
        Assert.Equal(sparse.Pack(), again.Pack());
        Assert.Equal(surface.ReadPixels(All), sparse.ToDense());
        Assert.Equal(sparse.Pack(), SparsePixels.FromDense(surface.ReadPixels(All), Size.Width, Size.Height).Pack());
    }

    [Fact]
    public void Unpack_RefusesDataOfTheWrongLength()
    {
        (int, int)[] cells = [(0, 0)];
        Assert.Throws<ArgumentException>(() => SparsePixels.Unpack(cells, new byte[256 * 256 * 4 - 1], Size.Width, Size.Height));
        Assert.Throws<ArgumentException>(() => SparsePixels.Unpack(cells, new byte[256 * 256 * 4 + 1], Size.Width, Size.Height));
    }

    // ---------- the file ----------

    [Fact]
    public void Manifest_DescribesTheTiles()
    {
        byte[] file = Save(MakeDoc(new CpuLayerSurfaceFactory()));
        JsonObject manifest = Manifest(file);
        Assert.Equal(3, (int)manifest["version"]!);
        JsonObject pixels = PaperPixels(manifest);
        Assert.Equal("tiles", (string)pixels["encoding"]!);
        Assert.Equal(256, (int)pixels["tileSize"]!);
        Assert.EndsWith(".tiles", (string)pixels["entry"]!);
        Assert.Equal("[[0,0],[2,1]]", pixels["tiles"]!.ToJsonString());
    }

    [Fact]
    public void DenseCapture_StillWritesRawEntries_InAVersion3File()
    {
        JsonObject manifest = Manifest(Save(MakeDoc(new CpuLayerSurfaceFactory()), PixelStorage.Dense));
        Assert.Equal(3, (int)manifest["version"]!);
        JsonObject pixels = PaperPixels(manifest);
        Assert.Equal("raw", (string)pixels["encoding"]!);
        Assert.EndsWith(".rgba", (string)pixels["entry"]!);
        Assert.Null(pixels["tiles"]);
    }

    [Fact]
    public void Sparse_RoundTrip_GivesTheSameDocument_OnBothSurfaceKinds()
    {
        foreach (ILayerSurfaceFactory factory in new ILayerSurfaceFactory[] { new CpuLayerSurfaceFactory(), new TiledSurfaceFactory() })
        {
            PaintDocument original = MakeDoc(factory, withMask: true);
            byte[] file = Save(original);
            foreach (ILayerSurfaceFactory target in new ILayerSurfaceFactory[] { new CpuLayerSurfaceFactory(), new TiledSurfaceFactory() })
            {
                DocumentLoadResult loaded = Load(file, target);
                Assert.Empty(loaded.Warnings);
                AssertSameDocument(original, loaded.Document);
            }
        }
    }

    [Fact]
    public void SparseAndDenseFiles_LoadTheSamePixels()
    {
        PaintDocument original = MakeDoc(new CpuLayerSurfaceFactory(), withMask: true);
        AssertSameDocument(Load(Save(original, PixelStorage.Dense)).Document, Load(Save(original, PixelStorage.Sparse)).Document);
    }

    [Fact]
    public void SaveLoadSave_GivesTheSameBytes_AndSavingTwiceToo()
    {
        PaintDocument original = MakeDoc(new TiledSurfaceFactory(), withMask: true);
        byte[] first = Save(original);
        Assert.Equal(first, Save(original));
        Assert.Equal(first, Save(Load(first, new TiledSurfaceFactory()).Document));
    }

    [Fact]
    public void ABottomFirstDocument_StoresTheSameTilesAndPixels_AsTheTopFirstOne()
    {
        PaintDocument top = MakeDoc(new CpuLayerSurfaceFactory());
        PaintDocument bottom = MakeDoc(new BottomFirstFactory());
        // the fake surface is faithful only for whole-surface operations, so give the bottom document the top one's pixels image by image
        foreach ((Layer t, Layer b) in top.Tree.Nodes().OfType<Layer>().Zip(bottom.Tree.Nodes().OfType<Layer>()))
            b.Surface.WritePixels(All, PixelRows.FlipVertical(t.Surface.ReadPixels(All), Size.Width, Size.Height));

        byte[] fromTop = Save(top);
        byte[] fromBottom = Save(bottom, order: SurfaceRowOrder.BottomFirst);
        Assert.Equal(PaperPixels(Manifest(fromTop))["tiles"]!.ToJsonString(), PaperPixels(Manifest(fromBottom))["tiles"]!.ToJsonString());
        AssertSameDocumentPixels(Load(fromTop).Document, Load(fromBottom).Document);
    }

    /// <summary>Like <see cref="AssertSameDocument"/> but matches layers by name (two documents built separately have different ids).</summary>
    private static void AssertSameDocumentPixels(PaintDocument a, PaintDocument b)
    {
        foreach (Layer la in a.Tree.Nodes().OfType<Layer>())
        {
            var lb = (Layer)b.Tree.Nodes().First(n => n.Name == la.Name);
            Assert.Equal(la.Surface.ReadPixels(All), lb.Surface.ReadPixels(All));
        }
    }

    [Fact]
    public void LoadingIntoABottomFirstSurface_FlipsTheWholeImage()
    {
        PaintDocument top = MakeDoc(new CpuLayerSurfaceFactory());
        DocumentLoadResult loaded = Load(Save(top), new BottomFirstFactory(), new LoadOptions(RowOrder: SurfaceRowOrder.BottomFirst));
        var original = (Layer)top.Tree.Nodes().First(n => n.Name == "Paper");
        var back = (Layer)loaded.Document.Tree.Nodes().First(n => n.Name == "Paper");
        Assert.Equal(PixelRows.FlipVertical(original.Surface.ReadPixels(All), Size.Width, Size.Height), back.Surface.ReadPixels(All));
    }

    [Fact]
    public void ALargeEmptyCanvas_GivesATinyFile_AndLoadsWithoutAllocatingItAll()
    {
        var big = new CanvasSize(8192, 8192);
        var tree = new LayerTree();
        var editor = new LayerTreeEditor(tree, new UndoStack(), new TiledSurfaceFactory(), big);
        Layer layer = editor.AddLayer(name: "Big");
        Paint(layer.Surface, new PixelRect(100, 100, 20, 20), 7);
        byte[] file = Save(new PaintDocument(big, tree));
        Assert.True(file.Length < 8000, $"{file.Length} bytes");

        DocumentFileInfo info = DocumentInspector.Inspect(new MemoryStream(file));
        Assert.Equal(1, info.StoredTiles);
        Assert.Equal(8192L * 8192 * 4, info.DenseBytes);

        DocumentLoadResult loaded = Load(file, new TiledSurfaceFactory());
        var back = (TiledSurface)((Layer)loaded.Document.Tree.Nodes().First()).Surface;
        Assert.Equal(1, back.AllocatedTiles);                                    // one 128-px tile, not 4096
    }

    [Fact]
    public void ATransparentDocument_HasNoTiles_AndRoundTrips()
    {
        var tree = new LayerTree();
        new LayerTreeEditor(tree, new UndoStack(), new CpuLayerSurfaceFactory(), Size).AddLayer(name: "Empty");
        var doc = new PaintDocument(Size, tree);
        byte[] file = Save(doc);
        Assert.Equal(0, DocumentInspector.Inspect(new MemoryStream(file)).StoredTiles);
        AssertSameDocument(doc, Load(file).Document);
    }

    // ---------- a file is input from outside ----------

    private static void AssertRefused(byte[] file, string expected, LoadOptions? options = null)
    {
        DocumentFormatException e = Assert.ThrowsAny<DocumentFormatException>(() => Load(file, options: options));
        Assert.Contains(expected, e.Message);
    }

    private static byte[] WithPaperTiles(string json) => EditManifest(Save(MakeDoc(new CpuLayerSurfaceFactory())), m => PaperPixels(m)["tiles"] = JsonNode.Parse(json));

    [Fact]
    public void ADuplicateTile_IsRefused() => AssertRefused(WithPaperTiles("[[0,0],[0,0]]"), "twice");

    [Theory]
    [InlineData("[[3,0]]")]
    [InlineData("[[0,2]]")]
    [InlineData("[[-1,0]]")]
    public void ATileOutsideTheCanvas_IsRefused(string tiles) => AssertRefused(WithPaperTiles(tiles), "outside");

    [Fact]
    public void MoreTilesThanTheGridHas_AreRefused() =>
        AssertRefused(WithPaperTiles("[[0,0],[1,0],[2,0],[0,1],[1,1],[2,1],[2,1]]"), "only 6");

    [Theory]
    [InlineData("[[1]]")]
    [InlineData("[[\"a\",0]]")]
    [InlineData("[[0,1.5]]")]
    [InlineData("[5]")]
    [InlineData("[[0,0,0]]")]
    public void ABadTilePair_IsRefused(string tiles) => AssertRefused(WithPaperTiles(tiles), "pair of integers");

    [Fact]
    public void AnotherTileSize_IsRefused() =>
        AssertRefused(EditManifest(Save(MakeDoc(new CpuLayerSurfaceFactory())), m => PaperPixels(m)["tileSize"] = 128), "tile size");

    [Fact]
    public void AVersion3FileWithoutAnEncoding_IsRefused() =>
        AssertRefused(EditManifest(Save(MakeDoc(new CpuLayerSurfaceFactory())), m => PaperPixels(m).Remove("encoding")), "Missing field 'encoding'");

    [Fact]
    public void AnUnknownEncoding_IsRefused() =>
        AssertRefused(EditManifest(Save(MakeDoc(new CpuLayerSurfaceFactory())), m => PaperPixels(m)["encoding"] = "zstd"), "Unknown pixel encoding");

    [Fact]
    public void AnEntryOfTheWrongLength_IsRefused()
    {
        byte[] file = Rewrite(Save(MakeDoc(new CpuLayerSurfaceFactory())), (name, data) => name == "layers/0001.tiles" ? data[..^4] : data);
        AssertRefused(file, "bytes, expected");
    }

    [Fact]
    public void ADamagedTileEntry_FailsItsHash()
    {
        byte[] file = FlipEntry(Save(MakeDoc(new CpuLayerSurfaceFactory())), "layers/0001.tiles");
        AssertRefused(file, "SHA-256");
        Assert.ThrowsAny<DocumentFormatException>(() => DocumentReader.Validate(new MemoryStream(file)));
    }

    [Fact]
    public void ValidateAcceptsAGoodSparseFile() =>
        Assert.Empty(DocumentReader.Validate(new MemoryStream(Save(MakeDoc(new TiledSurfaceFactory(), withMask: true)))));

    [Fact]
    public void WithRecoverCorrupt_OnlyTheDamagedLayerIsReplaced()
    {
        PaintDocument original = MakeDoc(new CpuLayerSurfaceFactory());
        byte[] file = FlipEntry(Save(original), "layers/0002.tiles");   // Ink
        DocumentLoadResult loaded = Load(file, options: new LoadOptions(RecoverCorrupt: true));
        Assert.Contains(loaded.Warnings, w => w.Contains("Ink"));
        var ink = (Layer)loaded.Document.Tree.Nodes().First(n => n.Name == "Ink");
        Assert.All(ink.Surface.ReadPixels(All), b => Assert.Equal(0, b));
        var paper = (Layer)loaded.Document.Tree.Nodes().First(n => n.Name == "Paper");
        Assert.Equal(((Layer)original.Tree.Nodes().First(n => n.Name == "Paper")).Surface.ReadPixels(All), paper.Surface.ReadPixels(All));
    }

    [Fact]
    public void ANewerVersion_IsStillRefused()
    {
        byte[] file = EditManifest(Save(MakeDoc(new CpuLayerSurfaceFactory())), m => m["version"] = DocumentFormat.Version + 1);
        AssertRefused(file, "newer");
    }

    // ---------- migration ----------

    private static void StripEncodings(JsonNode? node)
    {
        switch (node)
        {
            case JsonObject o:
                if (o.ContainsKey("entry") && o.ContainsKey("sha256")) o.Remove("encoding");
                foreach (KeyValuePair<string, JsonNode?> kv in o.ToArray()) StripEncodings(kv.Value);
                break;
            case JsonArray a:
                foreach (JsonNode? item in a) StripEncodings(item);
                break;
        }
    }

    [Fact]
    public void AVersion2File_OpensIdentically_WithoutWarnings()
    {
        PaintDocument original = MakeDoc(new CpuLayerSurfaceFactory(), withMask: true);
        byte[] v2 = EditManifest(Save(original, PixelStorage.Dense), m =>
        {
            m["version"] = 2;
            StripEncodings(m["nodes"]);
        });
        Assert.Null(PaperPixels(Manifest(v2))["encoding"]);          // the test file really looks like a version-2 file
        DocumentLoadResult loaded = Load(v2);
        Assert.Empty(loaded.Warnings);
        AssertSameDocument(original, loaded.Document);
    }

    [Fact]
    public void AVersion1File_GoesThroughBothMigrations()
    {
        PaintDocument original = MakeDoc(new CpuLayerSurfaceFactory());
        byte[] v1 = EditManifest(Save(original, PixelStorage.Dense), m =>
        {
            m["version"] = 1;
            m.Remove("artboards");
            StripEncodings(m["nodes"]);
        });
        DocumentLoadResult loaded = Load(v1);
        Assert.Empty(loaded.Warnings);
        Assert.Equal(0, loaded.Document.Artboards.Count);
        AssertSameDocument(original, loaded.Document);
    }

    [Fact]
    public void TilesMigration_AddsRawOnlyWhereMissing_AndIsSafeToRunTwice()
    {
        JsonObject manifest = JsonNode.Parse("""
            { "nodes": [
                { "pixels": { "entry": "layers/0001.rgba", "sha256": "x" }, "mask": { "entry": "masks/0001.rgba", "sha256": "y" } },
                { "children": [ { "pixels": { "encoding": "tiles", "entry": "layers/0002.tiles", "sha256": "z", "tileSize": 256, "tiles": [] } } ] } ] }
            """)!.AsObject();
        var migration = new TilesMigration();
        migration.Apply(manifest);
        string once = manifest.ToJsonString();
        Assert.Equal("raw", (string)manifest["nodes"]![0]!["pixels"]!["encoding"]!);
        Assert.Equal("raw", (string)manifest["nodes"]![0]!["mask"]!["encoding"]!);
        Assert.Equal("tiles", (string)manifest["nodes"]![1]!["children"]![0]!["pixels"]!["encoding"]!);
        migration.Apply(manifest);
        Assert.Equal(once, manifest.ToJsonString());
    }

    // ---------- the application path ----------

    [Fact]
    public async Task SessionSave_DefaultsToSparse_AndCanStillWriteDense()
    {
        string dir = Path.Combine(Path.GetTempPath(), "paintapp-sparse-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        try
        {
            DocumentSession session = DocumentSession.New(Size, new TiledSurfaceFactory());
            Paint(((Layer)session.Document.Tree.Root.Children[0]).Surface, new PixelRect(40, 40, 30, 30), 8);

            string sparsePath = Path.Combine(dir, "a.paintdoc");
            await session.SaveAsync(sparsePath, SurfaceRowOrder.TopFirst);
            DocumentFileInfo sparse = DocumentInspector.Inspect(sparsePath);
            Assert.Equal((3, 1, 0, 1), (sparse.FileVersion, sparse.TiledSurfaces, sparse.RawSurfaces, sparse.StoredTiles));

            string densePath = Path.Combine(dir, "b.paintdoc");
            await session.SaveAsync(densePath, SurfaceRowOrder.TopFirst, storage: PixelStorage.Dense);
            DocumentFileInfo dense = DocumentInspector.Inspect(densePath);
            Assert.Equal((3, 0, 1, 0), (dense.FileVersion, dense.TiledSurfaces, dense.RawSurfaces, dense.StoredTiles));
            Assert.True(sparse.FileBytes < dense.FileBytes);

            (DocumentSession a, _) = DocumentSession.Open(sparsePath, new TiledSurfaceFactory());
            (DocumentSession b, _) = DocumentSession.Open(densePath, new TiledSurfaceFactory());
            AssertSameDocument(a.Document, b.Document);
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    [Fact]
    public void TheInspector_CountsSurfacesAndTiles_AndRefusesGarbage()
    {
        DocumentFileInfo info = DocumentInspector.Inspect(new MemoryStream(Save(MakeDoc(new CpuLayerSurfaceFactory(), withMask: true))));
        Assert.Equal(3, info.FileVersion);
        Assert.Equal(new CanvasSize(600, 450), info.Size);
        Assert.Equal((3, 3, 0), (info.Surfaces, info.TiledSurfaces, info.RawSurfaces));      // Paper, Ink, Ink's mask
        Assert.Equal(2 + 4 + 6, info.StoredTiles);                                             // Paper 2, Ink 4, and a reveal-all mask is 255 everywhere, so all 6 tiles of it
        Assert.True(info.StoredBytes < info.DenseBytes);
        Assert.Contains("tiles", info.Describe());
        Assert.Throws<DocumentFormatException>(() => DocumentInspector.Inspect(new MemoryStream([1, 2, 3])));
    }

    // ---------- seeded property test ----------

    [Theory]
    [InlineData(1)]
    [InlineData(2)]
    [InlineData(3)]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(6)]
    [InlineData(7)]
    [InlineData(8)]
    [InlineData(9)]
    [InlineData(10)]
    [InlineData(11)]
    [InlineData(12)]
    public void RandomDocuments_RoundTripThroughSparseAndDense(int seed)
    {
        var rng = new Random(seed);
        var size = new CanvasSize(seed <= 2 ? rng.Next(1, 4) : rng.Next(1, 700), seed <= 2 ? rng.Next(1, 4) : rng.Next(1, 600));
        var whole = new PixelRect(0, 0, size.Width, size.Height);
        foreach (ILayerSurfaceFactory factory in new ILayerSurfaceFactory[] { new CpuLayerSurfaceFactory(), new TiledSurfaceFactory() })
        {
            var tree = new LayerTree();
            Layer layer = new LayerTreeEditor(tree, new UndoStack(), factory, size).AddLayer(name: "R");
            var local = new Random(seed);
            int spots = local.Next(0, 9);
            for (int i = 0; i < spots; i++)
            {
                int x = local.Next(size.Width), y = local.Next(size.Height);
                var r = new PixelRect(x, y, local.Next(1, Math.Min(90, size.Width - x) + 1), local.Next(1, Math.Min(90, size.Height - y) + 1));
                Paint(layer.Surface, r, seed * 100 + i);
            }

            var doc = new PaintDocument(size, tree);
            byte[] expected = layer.Surface.ReadPixels(whole);
            foreach (PixelStorage storage in new[] { PixelStorage.Sparse, PixelStorage.Dense })
            {
                var back = (Layer)Load(Save(doc, storage), new TiledSurfaceFactory()).Document.Tree.Nodes().First();
                Assert.Equal(expected, back.Surface.ReadPixels(whole));
            }
        }
    }
}

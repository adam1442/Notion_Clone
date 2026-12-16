using System.IO.Compression;
using System.Numerics;
using System.Text;
using System.Text.Json.Nodes;
using PaintApp.Core.Brushes;
using PaintApp.Core.Compositing;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Presets;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 19: the .paintdoc file, safe loading, atomic saving and the dirty flag. Everything uses the CPU surfaces; random data comes from <c>new Random(seed)</c>, so every run is the same.</summary>
public class DocumentFileTests
{
    private const int W = 6;
    private const int H = 4;
    private static readonly PixelRect All = new(0, 0, W, H);
    private static readonly CanvasSize Size = new(W, H);

    private sealed record Sample(PaintDocument Doc, Layer Paper, LayerGroup Group, Layer Shadow, Layer Top);

    private static void Fill(ILayerSurface surface, int seed)
    {
        var bytes = new byte[W * H * 4];
        new Random(seed).NextBytes(bytes);
        surface.WritePixels(All, bytes);
    }

    /// <summary>Paper / Group(isolated, 37 %, mask){ Shadow(Multiply, locked, disabled mask) } / Top(hidden, Persian name). Every field has a non-default value.</summary>
    private static Sample MakeSample()
    {
        var tree = new LayerTree();
        var editor = new LayerTreeEditor(tree, new UndoStack(), new CpuLayerSurfaceFactory(), Size);

        Layer paper = editor.AddLayer(name: "Paper");
        paper.Opacity = 0.8f;
        Fill(paper.Surface, 1);

        LayerGroup group = editor.AddGroup(name: "Shading");
        group.PassThrough = false;
        group.Opacity = 0.37f;
        group.BlendMode = BlendMode.Overlay;
        Fill(editor.AddMask(group)!.Surface, 4);

        Layer shadow = editor.AddLayer(group, name: "Shadow");
        shadow.BlendMode = BlendMode.Multiply;
        shadow.Locked = true;
        Fill(shadow.Surface, 2);
        LayerMask mask = editor.AddMask(shadow)!;
        mask.Enabled = false;
        Fill(mask.Surface, 3);

        Layer top = editor.AddLayer(name: "لایه‌ی بالا ✓");
        top.Visible = false;
        Fill(top.Surface, 5);

        return new Sample(new PaintDocument(Size, tree) { ActiveNodeId = shadow.Id }, paper, group, shadow, top);
    }

    private static byte[] Bytes(DocumentSnapshot snapshot, SaveOptions? options = null)
    {
        using var ms = new MemoryStream();
        DocumentWriter.Write(snapshot, ms, options);
        return ms.ToArray();
    }

    private static byte[] Bytes(PaintDocument doc) => Bytes(DocumentSnapshot.Capture(doc, SurfaceRowOrder.TopFirst));

    private static DocumentLoadResult Load(byte[] file, LoadOptions? options = null) =>
        DocumentReader.Read(new MemoryStream(file), new CpuLayerSurfaceFactory(), options);

    private static byte[] Rewrite(byte[] file, Func<string, byte[], byte[]?> edit)
    {
        using var input = new ZipArchive(new MemoryStream(file), ZipArchiveMode.Read);
        var output = new MemoryStream();
        using (var zip = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (ZipArchiveEntry entry in input.Entries)
            {
                using var data = new MemoryStream();
                using (Stream s = entry.Open()) s.CopyTo(data);
                byte[]? result = edit(entry.FullName, data.ToArray());
                if (result is null) continue;
                using Stream target = zip.CreateEntry(entry.FullName, CompressionLevel.Fastest).Open();
                target.Write(result);
            }
        }

        return output.ToArray();
    }

    private static byte[] EditManifest(byte[] file, Action<JsonObject> edit) => Rewrite(file, (name, data) =>
    {
        if (name != "manifest.json") return data;
        JsonObject manifest = JsonNode.Parse(data)!.AsObject();
        edit(manifest);
        return Encoding.UTF8.GetBytes(manifest.ToJsonString());
    });

    private static void AssertSameNode(ILayerNode a, ILayerNode b)
    {
        Assert.Equal(a.GetType(), b.GetType());
        Assert.Equal(a.Id, b.Id);
        Assert.Equal(a.Name, b.Name);
        Assert.Equal(a.Visible, b.Visible);
        Assert.Equal(a.Opacity, b.Opacity);
        Assert.Equal(a.BlendMode, b.BlendMode);
        Assert.Equal(a.Mask is null, b.Mask is null);
        if (a.Mask is not null && b.Mask is not null)
        {
            Assert.Equal(a.Mask.Enabled, b.Mask.Enabled);
            Assert.Equal(a.Mask.Surface.ReadPixels(All), b.Mask.Surface.ReadPixels(All));
        }

        if (a is Layer la && b is Layer lb)
        {
            Assert.Equal(la.Locked, lb.Locked);
            Assert.Equal(la.Surface.ReadPixels(All), lb.Surface.ReadPixels(All));
        }
        else if (a is LayerGroup ga && b is LayerGroup gb)
        {
            Assert.Equal(ga.PassThrough, gb.PassThrough);
            AssertSameChildren(ga, gb);
        }
    }

    private static void AssertSameChildren(LayerGroup a, LayerGroup b)
    {
        Assert.Equal(a.Children.Count, b.Children.Count);
        for (int i = 0; i < a.Children.Count; i++) AssertSameNode(a.Children[i], b.Children[i]);
    }

    private static string NewTempDir()
    {
        string dir = Path.Combine(Path.GetTempPath(), "paintdoc-tests-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        return dir;
    }

    // ---------- round trip ----------

    [Fact]
    public void RoundTrip_PreservesEveryFieldAndPixel()
    {
        Sample s = MakeSample();
        DocumentLoadResult loaded = Load(Bytes(s.Doc));

        Assert.Empty(loaded.Warnings);
        Assert.Equal(Size, loaded.Document.Size);
        Assert.Equal(s.Shadow.Id, loaded.Document.ActiveNodeId);
        AssertSameChildren(s.Doc.Tree.Root, loaded.Document.Tree.Root);
    }

    [Fact]
    public void RoundTrip_GivesTheSameCompositedImage()
    {
        Sample s = MakeSample();
        PaintDocument back = Load(Bytes(s.Doc)).Document;

        var paper = new Vector3(1f, 1f, 1f);
        Assert.Equal(TreeCompositor.ToRgba(s.Doc.Tree.Root, All, paper), TreeCompositor.ToRgba(back.Tree.Root, All, paper));
    }

    [Fact]
    public void SameDocument_WrittenTwice_GivesIdenticalBytes()
    {
        Sample s = MakeSample();
        Assert.Equal(Bytes(s.Doc), Bytes(s.Doc));
    }

    [Fact]
    public void EmptyDocument_RoundTrips()
    {
        var doc = new PaintDocument(Size, new LayerTree());
        PaintDocument back = Load(Bytes(doc)).Document;
        Assert.Empty(back.Tree.Root.Children);
        Assert.Null(back.ActiveNodeId);
        Assert.Null(back.ActiveBrush);
    }

    [Fact]
    public void Snapshot_IsACopy_LaterPaintingDoesNotChangeIt()
    {
        Sample s = MakeSample();
        DocumentSnapshot snapshot = DocumentSnapshot.Capture(s.Doc, SurfaceRowOrder.TopFirst);
        byte[] before = Bytes(snapshot);

        Fill(s.Paper.Surface, 999);
        s.Paper.Name = "Changed";

        Assert.Equal(before, Bytes(snapshot));
        Assert.NotEqual(before, Bytes(s.Doc));
    }

    [Fact]
    public void ActiveNode_ThatIsNotInTheTree_IsNotSaved()
    {
        Sample s = MakeSample();
        s.Doc.ActiveNodeId = Guid.NewGuid();
        Assert.Null(Load(Bytes(s.Doc)).Document.ActiveNodeId);
    }

    // ---------- row order ----------

    [Fact]
    public void RowOrder_FlipIsItsOwnInverse_AndChecksLength()
    {
        var data = new byte[W * H * 4];
        new Random(7).NextBytes(data);
        Assert.Equal(data, PixelRows.FlipVertical(PixelRows.FlipVertical(data, W, H), W, H));
        Assert.Equal(data[..(W * 4)], PixelRows.FlipVertical(data, W, H)[^(W * 4)..]);   // first row becomes last
        Assert.Throws<ArgumentException>(() => PixelRows.FlipVertical(new byte[10], W, H));
    }

    [Fact]
    public void BottomFirstSurface_GivesTheSameFile_AsTopFirst()
    {
        // One document (same ids), first with its pixels top-first (the CPU way), then re-stored bottom-first (the glReadPixels way).
        Sample s = MakeSample();
        byte[] fromTop = Bytes(DocumentSnapshot.Capture(s.Doc, SurfaceRowOrder.TopFirst));

        foreach (ILayerNode node in s.Doc.Tree.Nodes())
        {
            if (node is Layer layer) layer.Surface.WritePixels(All, PixelRows.FlipVertical(layer.Surface.ReadPixels(All), W, H));
            if (node.Mask is { } m) m.Surface.WritePixels(All, PixelRows.FlipVertical(m.Surface.ReadPixels(All), W, H));
        }

        byte[] fromBottom = Bytes(DocumentSnapshot.Capture(s.Doc, SurfaceRowOrder.BottomFirst));
        Assert.Equal(fromTop, fromBottom);

        // and loading into a bottom-first surface flips back
        PaintDocument loaded = Load(fromTop, new LoadOptions(RowOrder: SurfaceRowOrder.BottomFirst)).Document;
        AssertSameChildren(s.Doc.Tree.Root, loaded.Tree.Root);
    }

    // ---------- brush ----------

    [Fact]
    public void ActiveBrush_RoundTrips_ThroughThePresetCodec()
    {
        Sample s = MakeSample();
        var brush = new BrushSettings { Diameter = 37f, Hardness = 0.25f };
        var preset = new BrushPreset("Soft", "Sketch", brush);
        s.Doc.ActiveBrush = preset;

        DocumentLoadResult loaded = Load(Bytes(s.Doc));
        Assert.Equal(PresetJson.Write(preset), PresetJson.Write(loaded.Document.ActiveBrush!));
        Assert.Empty(loaded.Warnings);
    }

    [Fact]
    public void UnreadableBrush_IsAWarning_NotAFailure()
    {
        Sample s = MakeSample();
        s.Doc.ActiveBrush = new BrushPreset("Soft", "Sketch", new BrushSettings());
        byte[] file = EditManifest(Bytes(s.Doc), m => m["brush"] = new JsonObject { ["format"] = PresetJson.FormatName, ["version"] = 99 });

        DocumentLoadResult loaded = Load(file);
        Assert.Null(loaded.Document.ActiveBrush);
        Assert.Contains(loaded.Warnings, w => w.Contains("brush", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(3, loaded.Document.Tree.Root.Children.Count);   // the layers are still there
    }

    // ---------- versions and unknown content ----------

    [Fact]
    public void NewerVersion_IsRefusedWithAClearMessage()
    {
        byte[] file = EditManifest(Bytes(MakeSample().Doc), m => m["version"] = 99);
        var e = Assert.Throws<DocumentFormatException>(() => Load(file));
        Assert.Contains("newer", e.Message);
    }

    [Fact]
    public void UnknownFields_AreIgnored()
    {
        byte[] file = EditManifest(Bytes(MakeSample().Doc), m =>
        {
            m["futureFeature"] = new JsonObject { ["x"] = 1 };
            m["nodes"]![0]!["colorTag"] = "red";
        });

        DocumentLoadResult loaded = Load(file);
        Assert.Empty(loaded.Warnings);
        Assert.Equal(3, loaded.Document.Tree.Root.Children.Count);
    }

    [Theory]
    [InlineData("Dissolve")]
    [InlineData("5")]
    [InlineData("multiply")]
    public void UnknownBlendMode_BecomesNormal_WithAWarning(string name)
    {
        byte[] file = EditManifest(Bytes(MakeSample().Doc), m => m["nodes"]![0]!["blendMode"] = name);
        DocumentLoadResult loaded = Load(file);
        Assert.Equal(BlendMode.Normal, loaded.Document.Tree.Root.Children[0].BlendMode);
        Assert.Contains(loaded.Warnings, w => w.Contains(name));
    }

    [Fact]
    public void OpacityOutOfRange_IsClampedWithAWarning()
    {
        byte[] file = EditManifest(Bytes(MakeSample().Doc), m => m["nodes"]![0]!["opacity"] = 7.5);
        DocumentLoadResult loaded = Load(file);
        Assert.Equal(1f, loaded.Document.Tree.Root.Children[0].Opacity);
        Assert.Single(loaded.Warnings);
    }

    private sealed class RenameAlpha : IDocumentMigration
    {
        public int FromVersion => 0;

        public void Apply(JsonObject manifest) => Walk(manifest["nodes"]!.AsArray());

        private static void Walk(JsonArray nodes)
        {
            foreach (JsonObject node in nodes.Select(n => n!.AsObject()))
            {
                node["opacity"] = node["alpha"]!.DeepClone();
                node.Remove("alpha");
                if (node["children"] is JsonArray kids) Walk(kids);
            }
        }
    }

    [Fact]
    public void Migration_UpgradesAnOldFile_AndIsRequiredToOpenIt()
    {
        Sample s = MakeSample();
        byte[] oldFile = EditManifest(Bytes(s.Doc), m =>
        {
            m["version"] = 0;
            void Rename(JsonArray nodes)
            {
                foreach (JsonObject node in nodes.Select(n => n!.AsObject()))
                {
                    node["alpha"] = node["opacity"]!.DeepClone();
                    node.Remove("opacity");
                    if (node["children"] is JsonArray kids) Rename(kids);
                }
            }

            Rename(m["nodes"]!.AsArray());
        });

        Assert.Throws<DocumentFormatException>(() => Load(oldFile));
        DocumentLoadResult loaded = Load(oldFile, new LoadOptions(Migrations: [new RenameAlpha()]));
        AssertSameChildren(s.Doc.Tree.Root, loaded.Document.Tree.Root);
    }

    // ---------- hostile and damaged input ----------

    private sealed class NoSurfaces : ILayerSurfaceFactory
    {
        public ILayerSurface Create(int width, int height) => throw new Xunit.Sdk.XunitException("A surface was allocated although the file must be refused first.");
    }

    [Fact]
    public void HugeCanvas_IsRefusedBeforeAnyAllocation()
    {
        byte[] file = EditManifest(Bytes(MakeSample().Doc), m => m["canvas"] = new JsonObject { ["width"] = 100_000, ["height"] = 100_000 });
        Assert.Throws<DocumentFormatException>(() => DocumentReader.Read(new MemoryStream(file), new NoSurfaces()));
    }

    [Fact]
    public void PixelBudget_IsCheckedBeforeAnyAllocation()
    {
        byte[] file = Bytes(MakeSample().Doc);
        var e = Assert.Throws<DocumentFormatException>(() =>
            DocumentReader.Read(new MemoryStream(file), new NoSurfaces(), new LoadOptions(MaxTotalPixelBytes: 100)));
        Assert.Contains("limit", e.Message);
    }

    [Fact]
    public void TooManyNodes_AndTooDeepNesting_AreRefused()
    {
        byte[] many = EditManifest(Bytes(MakeSample().Doc), m =>
        {
            JsonArray nodes = m["nodes"]!.AsArray();
            for (int i = 0; i < DocumentFormat.MaxNodes + 1; i++)
                nodes.Add(new JsonObject { ["type"] = "group", ["id"] = Guid.NewGuid().ToString(), ["children"] = new JsonArray() });
        });
        Assert.Contains("more than", Assert.Throws<DocumentFormatException>(() => Load(many)).Message);

        byte[] deep = EditManifest(Bytes(MakeSample().Doc), m =>
        {
            JsonArray level = m["nodes"]!.AsArray();
            for (int i = 0; i < DocumentFormat.MaxDepth + 2; i++)
            {
                var inner = new JsonArray();
                level.Add(new JsonObject { ["type"] = "group", ["id"] = Guid.NewGuid().ToString(), ["children"] = inner });
                level = inner;
            }
        });
        Assert.Contains("deeper", Assert.Throws<DocumentFormatException>(() => Load(deep)).Message);
    }

    [Fact]
    public void DuplicateIds_WrongTypes_AndMissingFields_AreRefused()
    {
        Assert.Contains("twice", Assert.Throws<DocumentFormatException>(() =>
            Load(EditManifest(Bytes(MakeSample().Doc), m => m["nodes"]![1]!["id"] = m["nodes"]![0]!["id"]!.DeepClone()))).Message);
        Assert.Contains("wrong type", Assert.Throws<DocumentFormatException>(() =>
            Load(EditManifest(Bytes(MakeSample().Doc), m => m["nodes"]![0]!["opacity"] = "half"))).Message);
        Assert.Contains("Missing", Assert.Throws<DocumentFormatException>(() =>
            Load(EditManifest(Bytes(MakeSample().Doc), m => m.Remove("canvas")))).Message);
    }

    [Fact]
    public void NotAPaintDocument_GivesDocumentFormatException()
    {
        Assert.Throws<DocumentFormatException>(() => Load([]));
        Assert.Throws<DocumentFormatException>(() => Load(Encoding.ASCII.GetBytes("this is not a zip file at all")));
        Assert.Throws<DocumentFormatException>(() => Load(Rewrite(Bytes(MakeSample().Doc), (n, d) => n == "manifest.json" ? null : d)));
        Assert.Throws<DocumentFormatException>(() => Load(Rewrite(Bytes(MakeSample().Doc), (n, d) => n == "manifest.json" ? "{ nope"u8.ToArray() : d)));
        Assert.Throws<DocumentFormatException>(() => Load(EditManifest(Bytes(MakeSample().Doc), m => m["format"] = "something.else")));
    }

    [Fact]
    public void WrongSizedEntry_IsCorrupt()
    {
        byte[] file = Rewrite(Bytes(MakeSample().Doc), (n, d) => n == "layers/0001.rgba" ? new byte[d.Length + 1] : d);
        var e = Assert.Throws<CorruptEntryException>(() => Load(file));
        Assert.Contains("expected", e.Message);
    }

    [Fact]
    public void FlippedPixelByte_FailsTheHash_Strict_ButCanBeRecovered()
    {
        Sample s = MakeSample();
        byte[] file = Rewrite(Bytes(s.Doc), (n, d) =>
        {
            if (n != "layers/0001.rgba" && n != "masks/0001.rgba") return d;
            byte[] copy = [.. d];
            copy[0] ^= 0x01;
            return copy;
        });

        var e = Assert.Throws<CorruptEntryException>(() => Load(file));
        Assert.Contains("SHA-256", e.Message);
        Assert.ThrowsAny<DocumentFormatException>(() => DocumentReader.Validate(new MemoryStream(file)));

        DocumentLoadResult loaded = Load(file, new LoadOptions(RecoverCorrupt: true));
        Assert.Equal(2, loaded.Warnings.Count);

        var paper = (Layer)loaded.Document.Tree.Root.Children[0];
        Assert.All(paper.Surface.ReadPixels(All), b => Assert.Equal(0, b));                 // empty layer instead of damaged pixels
        var group = (LayerGroup)loaded.Document.Tree.Root.Children[1];
        var shadow = (Layer)group.Children[0];
        Assert.Equal(s.Shadow.Surface.ReadPixels(All), shadow.Surface.ReadPixels(All));     // the other layers are intact
        Assert.All(group.Mask!.Surface.ReadPixels(All), b => Assert.Equal(255, b));         // damaged mask: reveal all, never hide the user's work
    }

    [Fact]
    public void Fuzz_FlippingRandomBytes_NeverThrowsAnythingButDocumentFormatException()
    {
        byte[] file = Bytes(MakeSample().Doc);
        var random = new Random(20260101);
        int refused = 0;
        for (int i = 0; i < 400; i++)
        {
            byte[] copy = [.. file];
            for (int k = random.Next(1, 4); k > 0; k--) copy[random.Next(copy.Length)] ^= (byte)random.Next(1, 256);

            try { Load(copy); }
            catch (DocumentFormatException) { refused++; }
        }

        Assert.InRange(refused, 1, 400);   // some flips hit unused bytes (e.g. timestamps); the point is that nothing else was thrown
    }

    // ---------- disk: atomic save ----------

    [Fact]
    public void Save_ThenOpen_WorksOnDisk_AndLeavesNoTempFile()
    {
        string dir = NewTempDir();
        try
        {
            Sample s = MakeSample();
            string path = Path.Combine(dir, "a" + DocumentFormat.Extension);
            DocumentFile.Save(path, DocumentSnapshot.Capture(s.Doc, SurfaceRowOrder.TopFirst));

            Assert.Equal([path], Directory.GetFiles(dir));
            DocumentLoadResult loaded = DocumentFile.Open(path, new CpuLayerSurfaceFactory());
            AssertSameChildren(s.Doc.Tree.Root, loaded.Document.Tree.Root);
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    [Fact]
    public void SecondSave_KeepsABackup_OfThePreviousFile()
    {
        string dir = NewTempDir();
        try
        {
            string path = Path.Combine(dir, "a.paintdoc");
            Sample s = MakeSample();
            DocumentFile.Save(path, DocumentSnapshot.Capture(s.Doc, SurfaceRowOrder.TopFirst));
            byte[] first = File.ReadAllBytes(path);

            s.Paper.Name = "Edited";
            DocumentFile.Save(path, DocumentSnapshot.Capture(s.Doc, SurfaceRowOrder.TopFirst));

            Assert.Equal(first, File.ReadAllBytes(path + ".bak"));
            Assert.NotEqual(first, File.ReadAllBytes(path));
            Assert.Equal(2, Directory.GetFiles(dir).Length);

            File.Delete(path + ".bak");
            DocumentFile.Save(path, DocumentSnapshot.Capture(s.Doc, SurfaceRowOrder.TopFirst), new SaveOptions(KeepBackup: false));
            Assert.Equal([path], Directory.GetFiles(dir));
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    private sealed class Action1(Action<double> action) : IProgress<double>
    {
        public void Report(double value) => action(value);
    }

    [Fact]
    public void CancelledSave_LeavesTheOldFileUntouched_AndNoTempFile()
    {
        string dir = NewTempDir();
        try
        {
            string path = Path.Combine(dir, "a.paintdoc");
            Sample s = MakeSample();
            DocumentFile.Save(path, DocumentSnapshot.Capture(s.Doc, SurfaceRowOrder.TopFirst));
            byte[] before = File.ReadAllBytes(path);

            s.Paper.Name = "Edited";
            using var cts = new CancellationTokenSource();
            Assert.Throws<OperationCanceledException>(() => DocumentFile.Save(
                path, DocumentSnapshot.Capture(s.Doc, SurfaceRowOrder.TopFirst), progress: new Action1(_ => cts.Cancel()), cancel: cts.Token));

            Assert.Equal(before, File.ReadAllBytes(path));
            Assert.Equal([path], Directory.GetFiles(dir));
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    [Fact]
    public void SaveToMissingFolder_Throws_AndCreatesNothing()
    {
        string dir = NewTempDir();
        try
        {
            string path = Path.Combine(dir, "no-such-folder", "a.paintdoc");
            Assert.Throws<DirectoryNotFoundException>(() => DocumentFile.Save(path, DocumentSnapshot.Capture(MakeSample().Doc, SurfaceRowOrder.TopFirst)));
            Assert.Empty(Directory.GetFileSystemEntries(dir));
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    // ---------- dirty flag ----------

    private sealed class FakeCommand : IHistoryCommand
    {
        public string Name => "fake";

        public long SizeInBytes => 0;

        public void Undo() { }

        public void Redo() { }
    }

    [Fact]
    public void Dirty_FollowsUndoAndRedo()
    {
        var history = new UndoStack();
        var dirty = new DirtyTracker(history);
        Assert.False(dirty.IsDirty);

        history.Push(new FakeCommand());
        Assert.True(dirty.IsDirty);

        dirty.MarkClean(dirty.Capture());
        Assert.False(dirty.IsDirty);

        history.Push(new FakeCommand());
        Assert.True(dirty.IsDirty);
        history.Undo();
        Assert.False(dirty.IsDirty);   // back at the saved state
        history.Undo();
        Assert.True(dirty.IsDirty);    // before the saved state
        history.Redo();
        Assert.False(dirty.IsDirty);
    }

    [Fact]
    public void Dirty_NewEditAfterUndo_CannotLookClean()
    {
        var history = new UndoStack();
        var dirty = new DirtyTracker(history);
        history.Push(new FakeCommand());
        dirty.MarkClean(dirty.Capture());

        history.Undo();
        history.Push(new FakeCommand());   // a different command now sits where the saved one was
        Assert.True(dirty.IsDirty);
    }

    [Fact]
    public void Dirty_TrimmedHistory_StaysCorrect()
    {
        var history = new UndoStack(maxSteps: 2);
        var dirty = new DirtyTracker(history);
        for (int i = 0; i < 5; i++) history.Push(new FakeCommand());
        dirty.MarkClean(dirty.Capture());
        Assert.False(dirty.IsDirty);

        history.Push(new FakeCommand());
        Assert.True(dirty.IsDirty);
        history.Undo();
        Assert.False(dirty.IsDirty);
    }

    [Fact]
    public void Dirty_EditMadeWhileSaving_KeepsTheDocumentDirty()
    {
        var history = new UndoStack();
        var dirty = new DirtyTracker(history);
        history.Push(new FakeCommand());

        SavePoint atCapture = dirty.Capture();   // the save starts here
        history.Push(new FakeCommand());         // the user keeps painting while the file is written
        dirty.MarkClean(atCapture);              // the save ends

        Assert.True(dirty.IsDirty);
    }

    [Fact]
    public void Dirty_MarkDirty_ForChangesThatBypassUndo()
    {
        var history = new UndoStack();
        var dirty = new DirtyTracker(history);
        dirty.MarkDirty();
        Assert.True(dirty.IsDirty);

        dirty.MarkClean(dirty.Capture());
        Assert.False(dirty.IsDirty);

        SavePoint point = dirty.Capture();
        dirty.MarkDirty();
        dirty.MarkClean(point);
        Assert.True(dirty.IsDirty);
    }

    [Fact]
    public void Dirty_RaisesChanged()
    {
        var history = new UndoStack();
        var dirty = new DirtyTracker(history);
        int raised = 0;
        dirty.Changed += () => raised++;
        history.Push(new FakeCommand());
        dirty.MarkClean(dirty.Capture());
        Assert.Equal(2, raised);
    }

    // ---------- session ----------

    private sealed class BlockingProgress : IProgress<double>
    {
        public ManualResetEventSlim Started { get; } = new();

        public ManualResetEventSlim Release { get; } = new();

        public void Report(double value)
        {
            Started.Set();
            Release.Wait(TimeSpan.FromSeconds(20));
        }
    }

    [Fact]
    public void NewSession_HasOneLayer_IsClean_AndEmptyHistory()
    {
        DocumentSession session = DocumentSession.New(Size, new CpuLayerSurfaceFactory());
        Assert.False(session.Dirty.IsDirty);
        Assert.Equal(0, session.History.UndoCount);
        Assert.Equal("Untitled", session.DisplayName);
        Layer layer = Assert.IsType<Layer>(Assert.Single(session.Document.Tree.Root.Children));
        Assert.Equal(layer.Id, session.Document.ActiveNodeId);
    }

    [Fact]
    public async Task SaveAsync_ThenOpen_RestoresTheDocument_AndMarksItClean()
    {
        string dir = NewTempDir();
        try
        {
            DocumentSession session = DocumentSession.New(Size, new CpuLayerSurfaceFactory());
            var layer = (Layer)session.Document.Tree.Root.Children[0];
            Fill(layer.Surface, 11);
            session.Dirty.MarkDirty();
            Assert.True(session.Dirty.IsDirty);

            string path = Path.Combine(dir, "drawing.paintdoc");
            await session.SaveAsync(path, SurfaceRowOrder.TopFirst);

            Assert.False(session.Dirty.IsDirty);
            Assert.Equal(path, session.FilePath);
            Assert.Equal("drawing", session.DisplayName);

            (DocumentSession reopened, IReadOnlyList<string> warnings) = DocumentSession.Open(path, new CpuLayerSurfaceFactory());
            Assert.Empty(warnings);
            Assert.False(reopened.Dirty.IsDirty);
            AssertSameChildren(session.Document.Tree.Root, reopened.Document.Tree.Root);
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    [Fact]
    public async Task SaveAsync_WhileSaving_IsRefused_AndEditsDuringTheSaveKeepItDirty()
    {
        string dir = NewTempDir();
        try
        {
            Sample s = MakeSample();
            var session = new DocumentSession(s.Doc, new UndoStack());
            var blocking = new BlockingProgress();
            string path = Path.Combine(dir, "a.paintdoc");

            Task first = session.SaveAsync(path, SurfaceRowOrder.TopFirst, progress: blocking);
            Assert.True(blocking.Started.Wait(TimeSpan.FromSeconds(20)));
            Assert.True(session.IsSaving);

            await Assert.ThrowsAsync<InvalidOperationException>(() => session.SaveAsync(path, SurfaceRowOrder.TopFirst));
            session.History.Push(new FakeCommand());   // painting goes on during the save

            blocking.Release.Set();
            await first;

            Assert.False(session.IsSaving);
            Assert.True(session.Dirty.IsDirty);
            Assert.Equal(path, session.FilePath);
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    // ---------- bridge from the flat stack ----------

    [Fact]
    public void StackMigration_KeepsOrderAndActiveLayer()
    {
        var stack = new LayerStack();
        var factory = new CpuLayerSurfaceFactory();
        Layer a = new(Guid.NewGuid(), "A", factory.Create(W, H));
        Layer b = new(Guid.NewGuid(), "B", factory.Create(W, H));
        Layer c = new(Guid.NewGuid(), "C", factory.Create(W, H));
        stack.Insert(0, a);
        stack.Insert(1, b);
        stack.Insert(2, c);
        stack.Activate(b);

        PaintDocument doc = StackMigration.ToDocument(Size, stack);
        Assert.Equal(["A", "B", "C"], doc.Tree.Root.Children.Select(n => n.Name));
        Assert.Equal(b.Id, doc.ActiveNodeId);
        Assert.Equal(3, Load(Bytes(doc)).Document.Tree.Root.Children.Count);
    }
}

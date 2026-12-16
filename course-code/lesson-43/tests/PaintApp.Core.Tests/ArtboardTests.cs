using System.IO.Compression;
using System.Numerics;
using System.Text;
using System.Text.Json.Nodes;
using PaintApp.Core.Artboards;
using PaintApp.Core.Compositing;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 22: artboards. CPU reference only; random data comes from <c>new Random(seed)</c>, so every run is identical.</summary>
public class ArtboardTests
{
    private static readonly Vector4 Red = new(1f, 0f, 0f, 1f);
    private static readonly Vector4 Green = new(0f, 1f, 0f, 1f);
    private static readonly Vector4 Blue = new(0f, 0f, 1f, 1f);

    private sealed class Ctx
    {
        public required PaintDocument Doc { get; init; }
        public required UndoStack History { get; init; }
        public required ArtboardEditor Ed { get; init; }
        public required LayerTreeEditor Layers { get; init; }
        public required Layer Base { get; init; }
        public PixelRect Canvas => new(0, 0, Doc.Size.Width, Doc.Size.Height);
    }

    /// <summary>A document with one loose layer "Base" (so a board can always be deleted) and no boards.</summary>
    private static Ctx New(int w = 64, int h = 48)
    {
        var tree = new LayerTree();
        var history = new UndoStack();
        var size = new CanvasSize(w, h);
        var factory = new CpuLayerSurfaceFactory();
        var layers = new LayerTreeEditor(tree, history, factory, size);
        Layer baseLayer = layers.AddLayer(name: "Base");
        history.Clear();
        var doc = new PaintDocument(size, tree) { ActiveNodeId = baseLayer.Id };
        return new Ctx { Doc = doc, History = history, Ed = new ArtboardEditor(doc, history, factory), Layers = layers, Base = baseLayer };
    }

    private static CpuLayerSurface Surf(Layer l) => (CpuLayerSurface)l.Surface;

    private static Layer Inner(Artboard b) => (Layer)b.Group.Children[0];

    private static byte[] AllPixels(Layer l) => l.Surface.ReadPixels(new PixelRect(0, 0, l.Surface.Width, l.Surface.Height));

    private static Vector4 Px(Ctx c, int x, int y) => ArtboardCompositor.FlattenPixel(c.Doc, x, y);

    private static void Near(Vector4 expected, Vector4 actual, float tolerance = 1e-4f)
    {
        Assert.True(Vector4.Abs(expected - actual).Length() <= tolerance, $"expected {expected} but was {actual}");
    }

    private static Artboard Board(Ctx c, PixelRect r, string? name = null, ArtboardBackground? bg = null) =>
        c.Ed.Add(r, name, bg) ?? throw new InvalidOperationException("Add refused");

    // ───────────── model: add, remove, names, hit test ─────────────

    [Fact]
    public void Add_MakesAnIsolatedGroupWithOneLayerOnTop()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(4, 4, 20, 10));
        Assert.False(b.Group.PassThrough);
        Assert.Same(b.Group, c.Doc.Tree.Root.Children[^1]);
        Assert.Single(b.Group.Children);
        Assert.IsType<Layer>(b.Group.Children[0]);
        Assert.Equal(Inner(b).Id, c.Doc.ActiveNodeId);
        Assert.Equal(1, c.Doc.Artboards.Count);
        Assert.Equal(1, c.History.UndoCount);
    }

    [Fact]
    public void Add_ClampsToTheCanvas()
    {
        Ctx c = New(64, 48);
        Artboard b = Board(c, new PixelRect(-10, 40, 30, 30));
        Assert.Equal(new PixelRect(0, 40, 20, 8), b.Bounds);
    }

    [Fact]
    public void Add_OutsideTheCanvas_IsRefusedWithoutHistory()
    {
        Ctx c = New();
        Assert.Null(c.Ed.Add(new PixelRect(100, 100, 10, 10)));
        Assert.Null(c.Ed.Add(new PixelRect(0, 0, 0, 5)));
        Assert.Equal(0, c.History.UndoCount);
        Assert.Equal(0, c.Doc.Artboards.Count);
    }

    [Fact]
    public void Add_UndoRedo_RestoresTreeBoardsAndActiveNode()
    {
        Ctx c = New();
        Guid? active = c.Doc.ActiveNodeId;
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10));
        Guid innerId = Inner(b).Id;

        Assert.True(c.History.Undo());
        Assert.Equal(0, c.Doc.Artboards.Count);
        Assert.Single(c.Doc.Tree.Root.Children);
        Assert.Equal(active, c.Doc.ActiveNodeId);

        Assert.True(c.History.Redo());
        Assert.Equal(1, c.Doc.Artboards.Count);
        Assert.Same(b, c.Doc.Artboards.Active[0]);
        Assert.Equal(innerId, c.Doc.ActiveNodeId);
    }

    [Fact]
    public void Add_GivesUniqueDefaultNames()
    {
        Ctx c = New();
        Artboard a = Board(c, new PixelRect(0, 0, 4, 4));
        Artboard b = Board(c, new PixelRect(5, 0, 4, 4));
        Assert.Equal("Artboard 1", a.Name);
        Assert.Equal("Artboard 2", b.Name);
        Assert.True(c.Ed.Rename(a, "Home"));
        Assert.Equal("Artboard 1", Board(c, new PixelRect(10, 0, 4, 4)).Name);
        Assert.Equal("Poster", Board(c, new PixelRect(15, 0, 4, 4), " Poster ").Name);
    }

    [Fact]
    public void At_ReturnsTheTopmostVisibleBoardAndNullOutside()
    {
        Ctx c = New();
        Artboard low = Board(c, new PixelRect(0, 0, 20, 20));
        Artboard high = Board(c, new PixelRect(10, 10, 20, 20));
        Assert.Same(low, c.Doc.Artboards.At(5, 5));
        Assert.Same(high, c.Doc.Artboards.At(15, 15));
        Assert.Same(high, c.Doc.Artboards.At(29, 29));
        Assert.Null(c.Doc.Artboards.At(30, 30));
        Assert.Null(c.Doc.Artboards.At(40, 5));
        high.Group.Visible = false;
        Assert.Same(low, c.Doc.Artboards.At(15, 15));
    }

    [Fact]
    public void ABoardIsAliveOnlyWhileItsGroupIsAtTopLevel()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10));
        Assert.True(c.Layers.Delete(b.Group));
        Assert.Equal(0, c.Doc.Artboards.Count);
        Assert.Null(c.Doc.Artboards.Of(b.Group));
        Assert.True(c.History.Undo());
        Assert.Equal(1, c.Doc.Artboards.Count);
        Assert.Equal(new PixelRect(0, 0, 10, 10), c.Doc.Artboards.Active[0].Bounds);

        LayerGroup folder = c.Layers.AddGroup(name: "Folder");
        Assert.True(c.Layers.Move(b.Group, folder, 0));
        Assert.Equal(0, c.Doc.Artboards.Count);
        Surf(Inner(b)).Fill(new PixelRect(0, 0, 64, 48), Red);
        Near(new Vector4(1, 0, 0, 1), Px(c, 50, 40));   // not clipped any more
        Assert.True(c.History.Undo());
        Assert.Equal(1, c.Doc.Artboards.Count);
    }

    [Fact]
    public void Remove_DeletesGroupAndIsUndoable_WithPixels()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10));
        Surf(Inner(b)).Fill(new PixelRect(1, 1, 3, 3), Green);
        byte[] before = AllPixels(Inner(b));

        Assert.True(c.Ed.Remove(b));
        Assert.Equal(0, c.Doc.Artboards.Count);
        Assert.DoesNotContain(c.Doc.Tree.Root.Children, n => ReferenceEquals(n, b.Group));
        Assert.True(c.Doc.ActiveNodeId is { } id && c.Doc.Tree.Nodes().Any(n => n.Id == id));
        Assert.True(c.History.Top!.SizeInBytes > 0);

        Assert.True(c.History.Undo());
        Assert.Equal(before, AllPixels(Inner(b)));
        Assert.Same(b, c.Doc.Artboards.Active[0]);
    }

    [Fact]
    public void Remove_ForgetsTheBoard_AndUndoRemembersIt()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10));
        Assert.True(c.Ed.Remove(b));
        Assert.Null(c.Doc.Artboards.Find(b.Id));       // not just hidden: gone from the set
        Assert.True(c.History.Undo());
        Assert.Same(b, c.Doc.Artboards.Find(b.Id));
        Assert.True(c.History.Redo());
        Assert.Null(c.Doc.Artboards.Find(b.Id));
    }

    [Fact]
    public void Remove_RefusesToDeleteTheLastPixelLayer()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10));
        Assert.True(c.Layers.Delete(c.Base));   // now the board holds the only layer
        c.History.Clear();
        Assert.False(c.Ed.Remove(b));
        Assert.Equal(0, c.History.UndoCount);
    }

    // ───────────── compositor ─────────────

    [Fact]
    public void WithoutBoards_ResultIsExactlyTheTreeCompositor()
    {
        Ctx c = New(16, 12);
        var random = new Random(7);
        foreach (Layer layer in new[] { c.Base, c.Layers.AddLayer(), c.Layers.AddLayer() })
        {
            var bytes = new byte[16 * 12 * 4];
            for (int i = 0; i < bytes.Length; i += 4)
            {
                byte a = (byte)random.Next(256);
                bytes[i] = (byte)random.Next(a + 1);
                bytes[i + 1] = (byte)random.Next(a + 1);
                bytes[i + 2] = (byte)random.Next(a + 1);
                bytes[i + 3] = a;
            }

            layer.Surface.WritePixels(new PixelRect(0, 0, 16, 12), bytes);
        }

        c.Doc.Tree.Root.Children[1].Opacity = 0.6f;
        c.Doc.Tree.Root.Children[2].BlendMode = BlendMode.Multiply;
        for (int y = 0; y < 12; y++)
        {
            for (int x = 0; x < 16; x++) Assert.Equal(TreeCompositor.FlattenPixel(c.Doc.Tree.Root, x, y), Px(c, x, y));
        }
    }

    [Fact]
    public void ContentOutsideTheBoardIsClipped_WhenShown()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(10, 10, 20, 10));
        Surf(Inner(b)).Fill(c.Canvas, Red);
        Near(Red, Px(c, 10, 10));
        Near(Red, Px(c, 29, 19));
        Near(Vector4.Zero, Px(c, 9, 10));
        Near(Vector4.Zero, Px(c, 30, 10));
        Near(Vector4.Zero, Px(c, 10, 20));
    }

    [Fact]
    public void LooseLayersAreNeverClipped()
    {
        Ctx c = New();
        Board(c, new PixelRect(10, 10, 10, 10));
        Surf(c.Base).Fill(c.Canvas, Blue);
        Near(Blue, Px(c, 0, 0));
        Near(Blue, Px(c, 15, 15));
    }

    [Fact]
    public void Background_IsPaintedUnderTheContent_AndOnlyInsideTheBoard()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10), bg: ArtboardBackground.White);
        Surf(Inner(b)).Fill(new PixelRect(2, 2, 2, 2), new Vector4(1, 0, 0, 0.5f));
        Near(new Vector4(1, 1, 1, 1), Px(c, 8, 8));
        Near(new Vector4(1, 0.5f, 0.5f, 1), Px(c, 2, 2), 0.005f);   // half red over white (alpha is stored as 8 bits: 128/255)
        Near(Vector4.Zero, Px(c, 10, 10));
    }

    [Fact]
    public void TransparentBackground_LeavesAlphaZero()
    {
        Ctx c = New();
        Board(c, new PixelRect(0, 0, 10, 10));
        Near(Vector4.Zero, Px(c, 5, 5));
    }

    [Fact]
    public void BoardOpacity_FadesBackgroundAndContentTogether()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10), bg: ArtboardBackground.White);
        b.Group.Opacity = 0.5f;
        Near(new Vector4(0.5f, 0.5f, 0.5f, 0.5f), Px(c, 5, 5));
    }

    [Fact]
    public void BoardBlendMode_AppliesToTheWholeBoard()
    {
        Ctx c = New();
        Surf(c.Base).Fill(c.Canvas, Blue);
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10), bg: ArtboardBackground.White);
        b.Group.BlendMode = BlendMode.Multiply;   // white × blue = blue
        Near(Blue, Px(c, 5, 5));
        Surf(Inner(b)).Fill(new PixelRect(0, 0, 4, 4), Red);   // red × blue = black
        Near(new Vector4(0, 0, 0, 1), Px(c, 1, 1));
    }

    [Fact]
    public void OverlappingBoards_UpperOneWinsInTheOverlap()
    {
        Ctx c = New();
        Artboard low = Board(c, new PixelRect(0, 0, 20, 20), bg: new ArtboardBackground(255, 0, 0, 255));
        Artboard high = Board(c, new PixelRect(10, 10, 20, 20), bg: new ArtboardBackground(0, 255, 0, 255));
        Near(Red, Px(c, 5, 5));
        Near(Green, Px(c, 15, 15));
        Near(Green, Px(c, 25, 25));
        Assert.NotNull(low);
        Assert.NotNull(high);
    }

    [Fact]
    public void HiddenBoard_AndHiddenLayersInsideDrawNothing()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10), bg: ArtboardBackground.White);
        b.Group.Visible = false;
        Near(Vector4.Zero, Px(c, 5, 5));
        b.Group.Visible = true;
        Surf(Inner(b)).Fill(c.Canvas, Red);
        Inner(b).Visible = false;
        Near(new Vector4(1, 1, 1, 1), Px(c, 5, 5));
    }

    [Fact]
    public void BoardMask_HidesTheBoardWhereItIsBlack()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10), bg: ArtboardBackground.White);
        LayerMask mask = c.Layers.AddMask(b.Group, MaskFill.HideAll)!;
        Assert.NotNull(mask);
        Near(Vector4.Zero, Px(c, 5, 5));
    }

    // ───────────── export ─────────────

    [Fact]
    public void Render_ArtboardOnly_HasBoardSizeAndStraightPixels()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(10, 5, 6, 4), bg: ArtboardBackground.White);
        Surf(Inner(b)).Fill(new PixelRect(10, 5, 1, 1), new Vector4(1, 0, 0, 0.5f));
        byte[] rgba = ArtboardCompositor.Render(c.Doc, b, ExportScope.ArtboardOnly);
        Assert.Equal(6 * 4 * 4, rgba.Length);
        Assert.Equal(new byte[] { 255, 127, 127, 255 }, rgba[..4]);      // half red (stored as 128/255) over white: 255 − 128 = 127, opaque
        Assert.Equal(new byte[] { 255, 255, 255, 255 }, rgba[4..8]);
    }

    [Fact]
    public void Render_TransparentBackground_ExportsTransparentWithoutColorLeak()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 4, 4));
        Surf(Inner(b)).Fill(new PixelRect(0, 0, 1, 1), new Vector4(1, 0, 0, 0.5f));
        byte[] rgba = ArtboardCompositor.Render(c.Doc, b, ExportScope.ArtboardOnly);
        Assert.Equal(new byte[] { 255, 0, 0, 128 }, rgba[..4]);   // straight color, alpha kept
        Assert.Equal(new byte[] { 0, 0, 0, 0 }, rgba[4..8]);
    }

    [Fact]
    public void Render_Scopes_DifferInOverlapsAndLooseLayers()
    {
        Ctx c = New();
        Surf(c.Base).Fill(c.Canvas, Blue);
        Artboard low = Board(c, new PixelRect(0, 0, 20, 20), bg: new ArtboardBackground(255, 0, 0, 255));
        Board(c, new PixelRect(10, 10, 20, 20), bg: new ArtboardBackground(0, 255, 0, 255));
        byte[] only = ArtboardCompositor.Render(c.Doc, low, ExportScope.ArtboardOnly);
        byte[] onCanvas = ArtboardCompositor.Render(c.Doc, low, ExportScope.AsOnCanvas);
        int overlap = (15 * 20 + 15) * 4;
        Assert.Equal(new byte[] { 255, 0, 0, 255 }, only[overlap..(overlap + 4)]);
        Assert.Equal(new byte[] { 0, 255, 0, 255 }, onCanvas[overlap..(overlap + 4)]);
    }

    [Fact]
    public void Render_ArtboardOnly_IgnoresLooseLayers()
    {
        Ctx c = New();
        Surf(c.Base).Fill(c.Canvas, Blue);
        Artboard b = Board(c, new PixelRect(0, 0, 4, 4));
        Assert.Equal(new byte[] { 0, 0, 0, 0 }, ArtboardCompositor.Render(c.Doc, b, ExportScope.ArtboardOnly)[..4]);
        Assert.Equal(new byte[] { 0, 0, 255, 255 }, ArtboardCompositor.Render(c.Doc, b, ExportScope.AsOnCanvas)[..4]);
    }

    [Fact]
    public void Render_HiddenBoardStillRenders_AndIsDeterministic()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 8, 8), bg: ArtboardBackground.White);
        b.Group.Visible = false;
        byte[] first = ArtboardCompositor.Render(c.Doc, b, ExportScope.ArtboardOnly);
        Assert.Equal(new byte[] { 255, 255, 255, 255 }, first[..4]);
        Assert.Equal(first, ArtboardCompositor.Render(c.Doc, b, ExportScope.ArtboardOnly));
    }

    [Fact]
    public void ToStraight_Cases()
    {
        var px = new byte[4];
        ArtboardCompositor.ToStraight(new Vector4(0.5f, 0f, 0f, 0.5f), px);
        Assert.Equal(new byte[] { 255, 0, 0, 128 }, px);
        ArtboardCompositor.ToStraight(new Vector4(0.1f, 0.2f, 0.3f, 0.001f), px);   // rounds to alpha 0: no color
        Assert.Equal(new byte[] { 0, 0, 0, 0 }, px);
        ArtboardCompositor.ToStraight(new Vector4(0.2f, 0.4f, 0.6f, 1f), px);
        Assert.Equal(new byte[] { 51, 102, 153, 255 }, px);
    }

    [Fact]
    public void Background_HexRoundTrip_AndPremultiplied()
    {
        var bg = new ArtboardBackground(255, 128, 0, 204);
        Assert.Equal("#FF8000CC", bg.ToHex());
        Assert.True(ArtboardBackground.TryParseHex("#FF8000CC", out ArtboardBackground parsed));
        Assert.Equal(bg, parsed);
        Assert.False(ArtboardBackground.TryParseHex("FF8000CC", out _));
        Assert.False(ArtboardBackground.TryParseHex("#FF80", out _));
        Assert.False(ArtboardBackground.TryParseHex("#GG8000CC", out _));
        Assert.False(ArtboardBackground.TryParseHex(null, out _));
        Near(new Vector4(0.8f, 0.4f, 0f, 0.8f), bg.Premultiplied, 0.005f);
        Assert.True(ArtboardBackground.Transparent.IsTransparent);
    }

    // ───────────── editor: resize, rename, background, lock ─────────────

    [Fact]
    public void Resize_DoesNotTouchPixels_AndGrowingBringsContentBack()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 20, 20));
        Surf(Inner(b)).Fill(new PixelRect(15, 15, 4, 4), Red);
        byte[] pixels = AllPixels(Inner(b));

        Assert.True(c.Ed.Resize(b, new PixelRect(0, 0, 10, 10)));
        Assert.Equal(pixels, AllPixels(Inner(b)));
        Near(Vector4.Zero, Px(c, 16, 16));
        Assert.True(c.Ed.Resize(b, new PixelRect(0, 0, 20, 20)));
        Near(Red, Px(c, 16, 16));
    }

    [Fact]
    public void Resize_Rules()
    {
        Ctx c = New(64, 48);
        Artboard b = Board(c, new PixelRect(0, 0, 20, 20));
        Assert.False(c.Ed.Resize(b, new PixelRect(0, 0, 20, 20)));      // unchanged
        Assert.False(c.Ed.Resize(b, new PixelRect(200, 0, 5, 5)));      // misses the canvas
        Assert.True(c.Ed.Resize(b, new PixelRect(50, 40, 100, 100)));   // clamped
        Assert.Equal(new PixelRect(50, 40, 14, 8), b.Bounds);
        Assert.True(c.Ed.SetLocked(b, true));
        Assert.False(c.Ed.Resize(b, new PixelRect(0, 0, 5, 5)));        // locked
        Assert.Equal(new PixelRect(50, 40, 14, 8), b.Bounds);
        Assert.True(c.History.Undo());                                   // unlock
        Assert.True(c.History.Undo());                                   // resize
        Assert.Equal(new PixelRect(0, 0, 20, 20), b.Bounds);
    }

    [Fact]
    public void Rename_Trims_RefusesEmptyAndSame_AndUndoes()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 5, 5), "A");
        Assert.True(c.Ed.Rename(b, "  Poster "));
        Assert.Equal("Poster", b.Name);
        Assert.False(c.Ed.Rename(b, "   "));
        Assert.False(c.Ed.Rename(b, "Poster"));
        Assert.True(c.History.Undo());
        Assert.Equal("A", b.Name);
        Assert.True(c.History.Redo());
        Assert.Equal("Poster", b.Name);
    }

    [Fact]
    public void BackgroundAndLock_AreUndoable_AndChangeNothingElse()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 5, 5));
        byte[] pixels = AllPixels(Inner(b));
        Assert.True(c.Ed.SetBackground(b, ArtboardBackground.White));
        Assert.False(c.Ed.SetBackground(b, ArtboardBackground.White));
        Assert.True(c.Ed.SetLocked(b, true));
        Assert.False(c.Ed.SetLocked(b, true));
        Assert.Equal(pixels, AllPixels(Inner(b)));
        Assert.True(c.History.Undo());
        Assert.False(b.Locked);
        Assert.Equal(ArtboardBackground.White, b.Background);
        Assert.True(c.History.Undo());
        Assert.True(b.Background.IsTransparent);
    }

    [Fact]
    public void Changed_IsRaisedByEditsUndoAndRedo()
    {
        Ctx c = New();
        int count = 0;
        c.Doc.Artboards.Changed += () => count++;
        Artboard b = Board(c, new PixelRect(0, 0, 5, 5));
        c.Ed.Rename(b, "X");
        c.History.Undo();
        c.History.Redo();
        Assert.Equal(4, count);
    }

    // ───────────── editor: move ─────────────

    [Fact]
    public void Move_WithContent_MovesTheBoardsPixels_AndUndoIsExact()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 16, 16));
        Surf(Inner(b)).Fill(new PixelRect(2, 2, 4, 4), Red);
        byte[] before = AllPixels(Inner(b));

        Assert.True(c.Ed.Move(b, 10, 5));
        Assert.Equal(new PixelRect(10, 5, 16, 16), b.Bounds);
        Near(Red, Surf(Inner(b)).Pixel(12, 7));
        Near(Red, Surf(Inner(b)).Pixel(15, 10));
        Near(Vector4.Zero, Surf(Inner(b)).Pixel(2, 2));
        Near(Red, Px(c, 12, 7));

        Assert.True(c.History.Undo());
        Assert.Equal(before, AllPixels(Inner(b)));
        Assert.Equal(new PixelRect(0, 0, 16, 16), b.Bounds);
        Assert.True(c.History.Redo());
        Near(Red, Surf(Inner(b)).Pixel(12, 7));
    }

    [Fact]
    public void Move_WithoutContent_ChangesOnlyTheRectangle()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 16, 16));
        Surf(Inner(b)).Fill(new PixelRect(2, 2, 4, 4), Red);
        byte[] before = AllPixels(Inner(b));
        Assert.True(c.Ed.Move(b, 20, 10, withContent: false));
        Assert.Equal(before, AllPixels(Inner(b)));
        Assert.Equal(new PixelRect(20, 10, 16, 16), b.Bounds);
    }

    [Fact]
    public void Move_LeavesPixelsOutsideTheOldRectangleAlone()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10));
        Surf(Inner(b)).Fill(new PixelRect(30, 30, 3, 3), Green);   // overflow, outside the board
        Surf(Inner(b)).Fill(new PixelRect(1, 1, 2, 2), Red);
        Assert.True(c.Ed.Move(b, 5, 0));
        Near(Green, Surf(Inner(b)).Pixel(31, 31));
        Near(Red, Surf(Inner(b)).Pixel(6, 1));
    }

    [Fact]
    public void Move_DropsOpaqueContentOverWhatWasThere_AndKeepsTheHoleTransparent()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10));
        Surf(Inner(b)).Fill(new PixelRect(12, 0, 2, 2), Green);   // overflow where the content will land
        Surf(Inner(b)).Fill(new PixelRect(0, 0, 2, 2), Red);
        Assert.True(c.Ed.Move(b, 12, 0));
        Near(Red, Surf(Inner(b)).Pixel(12, 0));      // replaced, not mixed
        Near(Vector4.Zero, Surf(Inner(b)).Pixel(0, 0));
    }

    [Fact]
    public void Move_ClampsToTheCanvas_AndRefusesWhenNothingMoves()
    {
        Ctx c = New(64, 48);
        Artboard b = Board(c, new PixelRect(10, 10, 20, 20));
        Assert.True(c.Ed.Move(b, 1000, 1000));
        Assert.Equal(new PixelRect(44, 28, 20, 20), b.Bounds);
        Assert.False(c.Ed.Move(b, 5, 5));            // already against the corner
        Assert.False(c.Ed.Move(b, 0, 0));
        Assert.True(c.Ed.Move(b, -1000, -1000));
        Assert.Equal(new PixelRect(0, 0, 20, 20), b.Bounds);
    }

    [Fact]
    public void Move_IsOneUndoStep_AndHoldsMemory()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10));
        Surf(Inner(b)).Fill(new PixelRect(0, 0, 3, 3), Red);
        int steps = c.History.UndoCount;
        Assert.True(c.Ed.Move(b, 5, 5));
        Assert.Equal(steps + 1, c.History.UndoCount);
        Assert.True(c.History.Top!.SizeInBytes > 0);
    }

    [Fact]
    public void Move_RefusedWhenLocked_AndWhenWithContentMeetsAMask()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10));
        c.Ed.SetLocked(b, true);
        Assert.False(c.Ed.Move(b, 5, 5));
        c.Ed.SetLocked(b, false);

        c.Layers.AddMask(Inner(b));
        int steps = c.History.UndoCount;
        Assert.False(c.Ed.Move(b, 5, 5));
        Assert.Equal(steps, c.History.UndoCount);
        Assert.True(c.Ed.Move(b, 5, 5, withContent: false));
    }

    [Fact]
    public void Move_MovesNestedLayersToo()
    {
        Ctx c = New();
        Artboard b = Board(c, new PixelRect(0, 0, 10, 10));
        LayerGroup inner = c.Layers.AddGroup(b.Group, name: "Inner");
        Layer deep = c.Layers.AddLayer(inner);
        Surf(deep).Fill(new PixelRect(1, 1, 2, 2), Blue);
        Assert.True(c.Ed.Move(b, 7, 0));
        Near(Blue, Surf(deep).Pixel(8, 1));
        Near(Vector4.Zero, Surf(deep).Pixel(1, 1));
    }

    [Fact]
    public void Arrange_PutsBoardsInRows_WithContent_InOneStep()
    {
        Ctx c = New(100, 60);
        Artboard a = Board(c, new PixelRect(50, 40, 20, 10));
        Artboard b = Board(c, new PixelRect(0, 0, 30, 20));
        Artboard d = Board(c, new PixelRect(10, 30, 20, 10));
        Surf(Inner(a)).Fill(new PixelRect(52, 42, 2, 2), Red);
        int steps = c.History.UndoCount;

        Assert.True(c.Ed.Arrange(gap: 4, wrapWidth: 70));
        Assert.Equal(steps + 1, c.History.UndoCount);
        Assert.Equal(new PixelRect(4, 4, 20, 10), a.Bounds);
        Assert.Equal(new PixelRect(28, 4, 30, 20), b.Bounds);
        Assert.Equal(new PixelRect(4, 28, 20, 10), d.Bounds);   // 62 + 20 > 74 → next row, below the tallest (20)
        Near(Red, Surf(Inner(a)).Pixel(6, 6));

        Assert.True(c.History.Undo());
        Assert.Equal(new PixelRect(50, 40, 20, 10), a.Bounds);
        Near(Red, Surf(Inner(a)).Pixel(52, 42));
        Near(Vector4.Zero, Surf(Inner(a)).Pixel(6, 6));
    }

    [Fact]
    public void Arrange_Refusals_ChangeNothing()
    {
        Ctx c = New(50, 30);
        Assert.False(c.Ed.Arrange(2, 40));   // no boards
        Artboard a = Board(c, new PixelRect(0, 0, 30, 20));
        Artboard b = Board(c, new PixelRect(0, 0, 30, 20));
        int steps = c.History.UndoCount;
        Assert.False(c.Ed.Arrange(2, 100));  // 2 + 30 + 2 + 30 > 50 and wrapping needs 2 + 20 + 2 + 20 > 30
        Assert.Equal(steps, c.History.UndoCount);

        Ctx d = New(200, 100);
        Artboard x = Board(d, new PixelRect(50, 50, 10, 10));
        Board(d, new PixelRect(0, 0, 10, 10));
        d.Ed.SetLocked(x, true);
        Assert.False(d.Ed.Arrange(2, 100));
        Assert.Equal(new PixelRect(50, 50, 10, 10), x.Bounds);
        Assert.NotNull(a);
        Assert.NotNull(b);
    }

    // ───────────── editor: from layers ─────────────

    [Fact]
    public void FromNodes_WrapsLayersWhereTheTopOneWas_WithContentBounds()
    {
        Ctx c = New();
        Layer l1 = c.Layers.AddLayer(name: "L1");
        Layer l2 = c.Layers.AddLayer(name: "L2");
        Layer l3 = c.Layers.AddLayer(name: "L3");
        Surf(l1).Fill(new PixelRect(5, 6, 3, 3), Red);
        Surf(l3).Fill(new PixelRect(20, 10, 4, 2), Green);
        c.History.Clear();

        Artboard? b = c.Ed.FromNodes([l3, l1]);
        Assert.NotNull(b);
        Assert.Equal(new PixelRect(5, 6, 19, 6), b!.Bounds);                       // union of the two opaque areas
        Assert.Equal(["Base", "L2", b.Name], c.Doc.Tree.Root.Children.Select(n => n.Name).ToArray());
        Assert.Equal(["L1", "L3"], b.Group.Children.Select(n => n.Name).ToArray()); // original order kept
        Assert.False(b.Group.PassThrough);

        Assert.True(c.History.Undo());
        Assert.Equal(["Base", "L1", "L2", "L3"], c.Doc.Tree.Root.Children.Select(n => n.Name).ToArray());
        Assert.Equal(0, c.Doc.Artboards.Count);
        Assert.NotNull(l2);
    }

    [Fact]
    public void FromNodes_ExplicitBounds_AndGroupsAreAccepted()
    {
        Ctx c = New();
        LayerGroup g = c.Layers.AddGroup(name: "G");
        Layer inside = c.Layers.AddLayer(g);
        Surf(inside).Fill(new PixelRect(1, 1, 2, 2), Red);
        Artboard? b = c.Ed.FromNodes([g], "Mine", new PixelRect(0, 0, 8, 8), ArtboardBackground.White);
        Assert.NotNull(b);
        Assert.Equal("Mine", b!.Name);
        Assert.Equal(new PixelRect(0, 0, 8, 8), b.Bounds);
        Near(Red, Px(c, 1, 1));
        Near(new Vector4(1, 1, 1, 1), Px(c, 6, 6));
    }

    [Fact]
    public void FromNodes_Refusals()
    {
        Ctx c = New();
        Layer l = c.Layers.AddLayer();
        LayerGroup g = c.Layers.AddGroup();
        Layer nested = c.Layers.AddLayer(g);
        Surf(l).Fill(new PixelRect(0, 0, 2, 2), Red);
        Surf(nested).Fill(new PixelRect(0, 0, 2, 2), Red);
        c.History.Clear();

        Assert.Null(c.Ed.FromNodes([]));                         // nothing
        Assert.Null(c.Ed.FromNodes([nested]));                   // not a direct child of the root
        Assert.Null(c.Ed.FromNodes([c.Base]));                   // completely empty content, no bounds given
        Assert.Null(c.Ed.FromNodes([l, l]));                     // twice
        Assert.Null(c.Ed.FromNodes([l], bounds: new PixelRect(500, 500, 5, 5)));   // misses the canvas
        Artboard? first = c.Ed.FromNodes([g]);
        Assert.NotNull(first);
        Assert.Null(c.Ed.FromNodes([first!.Group]));             // already a board
        Assert.Equal(1, c.History.UndoCount);
    }

    // ───────────── geometry ─────────────

    [Fact]
    public void Row_Layout()
    {
        PixelRect[] sizes = [new(9, 9, 20, 10), new(9, 9, 30, 20), new(9, 9, 20, 10)];
        PixelRect[] r = ArtboardGeometry.Row(sizes, 4, 4, 4, 70);
        Assert.Equal([new PixelRect(4, 4, 20, 10), new PixelRect(28, 4, 30, 20), new PixelRect(4, 28, 20, 10)], r);
        Assert.Equal(r, ArtboardGeometry.Row(sizes, 4, 4, 4, 70));   // deterministic

        PixelRect[] fits = ArtboardGeometry.Row(sizes, 0, 0, 0, 70);   // exactly 70 wide: 20 + 30 + 20 fits without wrapping
        Assert.Equal(new PixelRect(50, 0, 20, 10), fits[2]);

        PixelRect[] wide = ArtboardGeometry.Row([new PixelRect(0, 0, 500, 10), new PixelRect(0, 0, 5, 5)], 0, 0, 2, 100);
        Assert.Equal(new PixelRect(0, 0, 500, 10), wide[0]);          // the first of a row never wraps
        Assert.Equal(new PixelRect(0, 12, 5, 5), wide[1]);
        Assert.Empty(ArtboardGeometry.Row([], 0, 0, 1, 10));
        Assert.Throws<ArgumentOutOfRangeException>(() => ArtboardGeometry.Row(sizes, 0, 0, -1, 10));
    }

    [Fact]
    public void OwnerFor_UsesTheCenter_AndTheTopmostBoard()
    {
        PixelRect[] topToBottom = [new(10, 10, 20, 20), new(0, 0, 40, 40)];
        PixelRect? Owner(PixelRect content) => ArtboardGeometry.OwnerFor<object>(topToBottom.Cast<object>(), o => (PixelRect)o, content) is { } o ? (PixelRect)o : null;

        Assert.Equal(topToBottom[0], Owner(new PixelRect(15, 15, 4, 4)));     // center in both → the top one
        Assert.Equal(topToBottom[1], Owner(new PixelRect(32, 32, 4, 4)));     // center only in the big one
        Assert.Equal(topToBottom[0], Owner(new PixelRect(0, 0, 40, 40)));     // center (20,20) decides, not the corners
        Assert.Null(Owner(new PixelRect(100, 100, 4, 4)));
        Assert.Equal(topToBottom[1], Owner(new PixelRect(28, 28, 4, 4)));     // center (30,30) is on the RIGHT edge, which is outside the small board (Right is exclusive)
    }

    [Theory]
    [InlineData(5, 5, 100, 100, 5, 5)]
    [InlineData(1000, 0, 100, 100, 70, 0)]      // rect x=10,w=20 → max dx = 100 - 30
    [InlineData(-1000, -1000, 100, 100, -10, -10)]
    [InlineData(0, 0, 100, 100, 0, 0)]
    public void ClampShift_KeepsTheRectOnTheCanvas(int dx, int dy, int cw, int ch, int expectedDx, int expectedDy)
    {
        Assert.Equal((expectedDx, expectedDy), ArtboardGeometry.ClampShift(new PixelRect(10, 10, 20, 20), dx, dy, cw, ch));
    }

    // ───────────── .paintdoc ─────────────

    private sealed record Saved(Ctx Ctx, Artboard Phone, Artboard Poster, byte[] File);

    private static Saved SaveSample()
    {
        Ctx c = New(80, 50);
        Surf(c.Base).Fill(new PixelRect(0, 0, 80, 50), new Vector4(0.2f, 0.3f, 0.4f, 1f));
        Artboard phone = Board(c, new PixelRect(4, 4, 30, 40), "Phone", new ArtboardBackground(255, 255, 255, 255));
        Artboard poster = Board(c, new PixelRect(40, 8, 36, 20), "Poster ✓ پوستر", new ArtboardBackground(10, 20, 30, 128));
        Surf(Inner(phone)).Fill(new PixelRect(6, 6, 10, 10), Red);
        Surf(Inner(poster)).Fill(new PixelRect(44, 10, 8, 8), Green);
        c.Ed.SetLocked(poster, true);
        return new Saved(c, phone, poster, Bytes(c.Doc));
    }

    private static byte[] Bytes(PaintDocument doc)
    {
        using var ms = new MemoryStream();
        DocumentWriter.Write(DocumentSnapshot.Capture(doc, SurfaceRowOrder.TopFirst), ms);
        return ms.ToArray();
    }

    private static DocumentLoadResult Load(byte[] file) => DocumentReader.Read(new MemoryStream(file), new CpuLayerSurfaceFactory());

    private static byte[] EditManifest(byte[] file, Action<JsonObject> change)
    {
        using var input = new ZipArchive(new MemoryStream(file), ZipArchiveMode.Read);
        var output = new MemoryStream();
        using (var zip = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (ZipArchiveEntry entry in input.Entries)
            {
                using var buffer = new MemoryStream();
                using (Stream s = entry.Open()) s.CopyTo(buffer);
                byte[] data = buffer.ToArray();
                if (entry.FullName == DocumentFormat.ManifestEntry)
                {
                    var root = (JsonObject)JsonNode.Parse(data)!;
                    change(root);
                    data = Encoding.UTF8.GetBytes(root.ToJsonString());
                }

                ZipArchiveEntry copy = zip.CreateEntry(entry.FullName, entry.FullName == DocumentFormat.MimeEntry ? CompressionLevel.NoCompression : CompressionLevel.Fastest);
                using Stream o = copy.Open();
                o.Write(data);
            }
        }

        return output.ToArray();
    }

    [Fact]
    public void FileVersionIsThree_AndTheManifestListsTheBoards()
    {
        Assert.Equal(3, DocumentFormat.Version);   // 2 in lesson 22; 3 since lesson 36c (the board list did not change)
        Saved s = SaveSample();
        JsonObject manifest = Manifest(s.File);
        Assert.Equal(3, (int)manifest["version"]!);
        JsonArray boards = manifest["artboards"]!.AsArray();
        Assert.Equal(2, boards.Count);
        Assert.Equal(s.Phone.Id.ToString(), (string)boards[0]!["group"]!);
        Assert.Equal("#FFFFFFFF", (string)boards[0]!["background"]!);
        Assert.True((bool)boards[1]!["locked"]!);
    }

    private static JsonObject Manifest(byte[] file)
    {
        using var zip = new ZipArchive(new MemoryStream(file), ZipArchiveMode.Read);
        using Stream s = zip.GetEntry(DocumentFormat.ManifestEntry)!.Open();
        return (JsonObject)JsonNode.Parse(s)!;
    }

    [Fact]
    public void RoundTrip_KeepsBoardsOrderFactsAndEveryPixel()
    {
        Saved s = SaveSample();
        DocumentLoadResult loaded = Load(s.File);
        Assert.Empty(loaded.Warnings);
        IReadOnlyList<Artboard> a = s.Ctx.Doc.Artboards.Active;
        IReadOnlyList<Artboard> b = loaded.Document.Artboards.Active;
        Assert.Equal(a.Count, b.Count);
        for (int i = 0; i < a.Count; i++)
        {
            Assert.Equal(a[i].Id, b[i].Id);
            Assert.Equal(a[i].Name, b[i].Name);
            Assert.Equal(a[i].Bounds, b[i].Bounds);
            Assert.Equal(a[i].Background, b[i].Background);
            Assert.Equal(a[i].Locked, b[i].Locked);
            Assert.False(b[i].Group.PassThrough);
        }

        var shown = new PaintDocument(s.Ctx.Doc.Size, s.Ctx.Doc.Tree);
        for (int y = 0; y < 50; y++)
        {
            for (int x = 0; x < 80; x++) Assert.Equal(ArtboardCompositor.FlattenPixel(s.Ctx.Doc, x, y), ArtboardCompositor.FlattenPixel(loaded.Document, x, y));
        }

        Assert.NotNull(shown);
    }

    [Fact]
    public void Saving_TwiceGivesTheSameBytes_AndNoBoardsStillRoundTrips()
    {
        Saved s = SaveSample();
        Assert.Equal(s.File, Bytes(s.Ctx.Doc));
        Ctx plain = New(10, 10);
        DocumentLoadResult loaded = Load(Bytes(plain.Doc));
        Assert.Equal(0, loaded.Document.Artboards.Count);
        Assert.Empty(loaded.Warnings);
    }

    [Fact]
    public void OnlyActiveBoardsAreSaved()
    {
        Saved s = SaveSample();
        LayerGroup folder = s.Ctx.Layers.AddGroup(name: "Folder");
        Assert.True(s.Ctx.Layers.Move(s.Phone.Group, folder, 0));   // phone is no longer top-level
        DocumentLoadResult loaded = Load(Bytes(s.Ctx.Doc));
        Assert.Equal([s.Poster.Id], loaded.Document.Artboards.Active.Select(b => b.Id).ToArray());
        Assert.Empty(loaded.Warnings);
    }

    [Fact]
    public void AVersionOneFile_OpensWithoutBoards_AndWithoutWarnings()
    {
        Saved s = SaveSample();
        byte[] v1 = EditManifest(s.File, r =>
        {
            r["version"] = 1;
            r.Remove("artboards");
        });
        DocumentLoadResult loaded = Load(v1);
        Assert.Equal(0, loaded.Document.Artboards.Count);
        Assert.Empty(loaded.Warnings);
        Assert.Contains(loaded.Document.Tree.Root.Children, n => n.Name == "Phone");   // the groups are still there
    }

    [Fact]
    public void ANewerFile_IsRefusedWithAReadableMessage()
    {
        Saved s = SaveSample();
        byte[] v4 = EditManifest(s.File, r => r["version"] = DocumentFormat.Version + 1);   // was a literal 3 until lesson 36c
        DocumentFormatException e = Assert.Throws<DocumentFormatException>(() => Load(v4));
        Assert.Contains("newer", e.Message);
    }

    [Fact]
    public void MalformedBoardEntries_AreErrors()
    {
        Saved s = SaveSample();
        Assert.Throws<DocumentFormatException>(() => Load(EditManifest(s.File, r => r["artboards"] = "nope")));
        Assert.Throws<DocumentFormatException>(() => Load(EditManifest(s.File, r => r["artboards"]![0]!.AsObject().Remove("width"))));
        Assert.Throws<DocumentFormatException>(() => Load(EditManifest(s.File, r => r["artboards"]![0]!["width"] = "wide")));
        Assert.Throws<DocumentFormatException>(() => Load(EditManifest(s.File, r => r["artboards"]![0]!["group"] = "not-a-guid")));
        Assert.Throws<DocumentFormatException>(() => Load(EditManifest(s.File, r => r["artboards"]![0] = 5)));
        Assert.Throws<DocumentFormatException>(() => Load(EditManifest(s.File, r =>
        {
            var many = new JsonArray();
            for (int i = 0; i <= DocumentFormat.MaxNodes; i++) many.Add(r["artboards"]![0]!.DeepClone());
            r["artboards"] = many;
        })));
    }

    [Fact]
    public void BoardsThatMakeNoSense_AreRepairedWithWarnings_AndTheDocumentOpens()
    {
        Saved s = SaveSample();

        DocumentLoadResult missing = Load(EditManifest(s.File, r => r["artboards"]![0]!["group"] = Guid.NewGuid().ToString()));
        Assert.Equal(1, missing.Document.Artboards.Count);
        Assert.Contains(missing.Warnings, w => w.Contains("not a top-level group"));

        DocumentLoadResult twice = Load(EditManifest(s.File, r => r["artboards"]!.AsArray().Add(r["artboards"]![0]!.DeepClone())));
        Assert.Equal(2, twice.Document.Artboards.Count);
        Assert.Contains(twice.Warnings, w => w.Contains("twice"));

        DocumentLoadResult outside = Load(EditManifest(s.File, r => r["artboards"]![0]!["x"] = 1000));
        Assert.Equal(1, outside.Document.Artboards.Count);
        Assert.Contains(outside.Warnings, w => w.Contains("outside the canvas"));

        DocumentLoadResult cut = Load(EditManifest(s.File, r => r["artboards"]![0]!["width"] = 10000));
        Assert.Equal(new PixelRect(4, 4, 76, 40), cut.Document.Artboards.Active[0].Bounds);
        Assert.Contains(cut.Warnings, w => w.Contains("cut to the canvas"));

        DocumentLoadResult hex = Load(EditManifest(s.File, r => r["artboards"]![0]!["background"] = "white"));
        Assert.True(hex.Document.Artboards.Active[0].Background.IsTransparent);
        Assert.Contains(hex.Warnings, w => w.Contains("#RRGGBBAA"));

        DocumentLoadResult pass = Load(EditManifest(s.File, r =>
        {
            foreach (JsonNode? n in r["nodes"]!.AsArray())
            {
                if ((string)n!["id"]! == s.Phone.Id.ToString()) n["passThrough"] = true;
            }
        }));
        Assert.False(pass.Document.Artboards.Active[0].Group.PassThrough);
        Assert.Contains(pass.Warnings, w => w.Contains("Pass Through"));
    }
}

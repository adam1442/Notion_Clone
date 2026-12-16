using PaintApp.Core.Artboards;
using PaintApp.Core.Canvas;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 37: Canvas Size with an anchor, undo groups, and artboards that grow the canvas.</summary>
public sealed class CanvasResizeTests
{
    private static readonly CanvasSize Start = new(100, 80);

    // ---------- helpers ----------

    private static ILayerSurfaceFactory Factory(string kind) => SurfaceFactories.FromName(kind);

    private static byte[] Solid(int w, int h, byte r, byte g, byte b, byte a = 255)
    {
        var bytes = new byte[w * h * 4];
        for (int i = 0; i < bytes.Length; i += 4)
        {
            bytes[i] = r;
            bytes[i + 1] = g;
            bytes[i + 2] = b;
            bytes[i + 3] = a;
        }

        return bytes;
    }

    private static void Mark(ILayerSurface s, int x, int y, byte r = 200) => s.WritePixels(new PixelRect(x, y, 1, 1), [r, 0, 0, 255]);

    private static byte[] Px(ILayerSurface s, int x, int y) => s.ReadPixels(new PixelRect(x, y, 1, 1));

    private static (DocumentSession Session, Layer Layer, CanvasResizer Resizer) Make(string kind = "tiled")
    {
        ILayerSurfaceFactory factory = Factory(kind);
        DocumentSession session = DocumentSession.New(Start, factory);
        var layer = (Layer)session.Document.Tree.Root.Children[0];
        return (session, layer, new CanvasResizer(session.Document, session.History, factory));
    }

    private static string Hash(PaintDocument doc)
    {
        var all = new List<byte>();
        foreach (Layer l in doc.Tree.Layers()) all.AddRange(l.Surface.ReadPixels(new PixelRect(0, 0, l.Surface.Width, l.Surface.Height)));
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(all.ToArray()));
    }

    // ---------- the planner (pure arithmetic) ----------

    [Theory]
    [InlineData(CanvasAnchor.TopLeft, 0, 0)]
    [InlineData(CanvasAnchor.Top, 100, 0)]
    [InlineData(CanvasAnchor.TopRight, 200, 0)]
    [InlineData(CanvasAnchor.Left, 0, 60)]
    [InlineData(CanvasAnchor.Center, 100, 60)]
    [InlineData(CanvasAnchor.Right, 200, 60)]
    [InlineData(CanvasAnchor.BottomLeft, 0, 120)]
    [InlineData(CanvasAnchor.Bottom, 100, 120)]
    [InlineData(CanvasAnchor.BottomRight, 200, 120)]
    public void Growing_100x80_to_300x200_puts_the_old_canvas_at_the_anchor(CanvasAnchor anchor, int dx, int dy)
    {
        CanvasResizePlan plan = CanvasPlanner.Anchored(Start, new CanvasSize(300, 200), anchor);
        Assert.Equal((dx, dy), (plan.OffsetX, plan.OffsetY));
        Assert.Equal(new PixelRect(dx, dy, 100, 80), plan.Kept);   // nothing is cut when growing
    }

    [Fact]
    public void Centre_offset_is_floor_of_half_the_difference_even_when_negative()
    {
        Assert.Equal(1, CanvasPlanner.Anchored(new CanvasSize(5, 5), new CanvasSize(8, 8), CanvasAnchor.Center).OffsetX);   // floor(1.5)
        Assert.Equal(-2, CanvasPlanner.Anchored(new CanvasSize(5, 5), new CanvasSize(2, 2), CanvasAnchor.Center).OffsetX);  // floor(-1.5), not -1
        Assert.Equal(-3, CanvasPlanner.Anchored(new CanvasSize(10, 10), new CanvasSize(4, 4), CanvasAnchor.Center).OffsetY);
    }

    [Fact]
    public void Shrinking_with_the_bottom_right_anchor_keeps_the_lower_right_part()
    {
        CanvasResizePlan plan = CanvasPlanner.Anchored(Start, new CanvasSize(40, 30), CanvasAnchor.BottomRight);
        Assert.Equal((-60, -50), (plan.OffsetX, plan.OffsetY));
        Assert.Equal(new PixelRect(0, 0, 40, 30), plan.Kept);
        Assert.Equal(new PixelRect(60, 50, 40, 30), plan.KeptInOld);
    }

    [Fact]
    public void ToContain_never_shrinks_and_is_a_no_op_when_the_rectangle_fits()
    {
        CanvasResizePlan plan = CanvasPlanner.ToContain(Start, new PixelRect(10, 10, 20, 20))!.Value;
        Assert.True(plan.IsNoOp);
        Assert.Equal(Start, plan.New);
        Assert.True(CanvasPlanner.ToContain(Start, PixelRect.Empty)!.Value.IsNoOp);
    }

    [Theory]
    [InlineData(90, 10, 50, 10, 140, 80, 0, 0)]       // sticks out to the right
    [InlineData(10, 70, 10, 50, 100, 120, 0, 0)]      // sticks out at the bottom
    [InlineData(-30, 10, 40, 10, 130, 80, 30, 0)]     // sticks out to the left: offset = 30
    [InlineData(10, -20, 10, 30, 100, 100, 0, 20)]    // sticks out at the top
    [InlineData(-5, -5, 200, 200, 200, 200, 5, 5)]    // both
    public void ToContain_adds_space_only_on_the_sides_that_need_it(int x, int y, int w, int h, int newW, int newH, int ox, int oy)
    {
        CanvasResizePlan plan = CanvasPlanner.ToContain(Start, new PixelRect(x, y, w, h))!.Value;
        Assert.Equal((newW, newH, ox, oy), (plan.New.Width, plan.New.Height, plan.OffsetX, plan.OffsetY));
        PixelRect moved = plan.ToNew(new PixelRect(x, y, w, h));
        Assert.Equal(moved, moved.Intersect(plan.NewCanvas));   // the rectangle really is inside afterwards
    }

    [Fact]
    public void ToContain_adds_the_margin_on_every_side_and_refuses_more_than_MaxSide()
    {
        CanvasResizePlan plan = CanvasPlanner.ToContain(Start, new PixelRect(100, 0, 10, 10), margin: 4)!.Value;
        Assert.Equal((114, 84, 0, 4), (plan.New.Width, plan.New.Height, plan.OffsetX, plan.OffsetY));
        Assert.Null(CanvasPlanner.ToContain(Start, new PixelRect(0, 0, CanvasPlanner.MaxSide + 1, 10)));
        Assert.Null(CanvasPlanner.ToContain(Start, new PixelRect(int.MinValue, 0, 10, 10)));   // no overflow
        Assert.NotNull(CanvasPlanner.ToContain(Start, new PixelRect(0, 0, CanvasPlanner.MaxSide, CanvasPlanner.MaxSide)));
    }

    [Fact]
    public void ToFit_makes_the_target_the_whole_canvas()
    {
        CanvasResizePlan plan = CanvasPlanner.ToFit(Start, new PixelRect(30, 20, 40, 10))!.Value;
        Assert.Equal((40, 10, -30, -20), (plan.New.Width, plan.New.Height, plan.OffsetX, plan.OffsetY));
        Assert.Null(CanvasPlanner.ToFit(Start, PixelRect.Empty));
        Assert.Null(CanvasPlanner.ToFit(Start, new PixelRect(0, 0, CanvasPlanner.MaxSide + 1, 5)));
    }

    // ---------- the resizer ----------

    [Theory]
    [InlineData("tiled", CanvasAnchor.TopLeft)]
    [InlineData("tiled", CanvasAnchor.Center)]
    [InlineData("tiled", CanvasAnchor.BottomRight)]
    [InlineData("cpu", CanvasAnchor.TopRight)]
    [InlineData("cpu", CanvasAnchor.BottomLeft)]
    public void Growing_moves_the_pixels_with_the_anchor_and_the_new_area_is_transparent(string kind, CanvasAnchor anchor)
    {
        var (session, layer, resizer) = Make(kind);
        Mark(layer.Surface, 10, 7);
        CanvasResizeResult result = resizer.Resize(new CanvasSize(260, 190), anchor);

        Assert.Equal(CanvasResizeStatus.Done, result.Status);
        Assert.Equal(new CanvasSize(260, 190), session.Document.Size);
        Assert.Equal((260, 190), (layer.Surface.Width, layer.Surface.Height));
        Assert.Equal(200, Px(layer.Surface, 10 + result.OffsetX, 7 + result.OffsetY)[0]);
        Assert.All(Px(layer.Surface, result.OffsetX == 0 ? 259 : 0, result.OffsetY == 0 ? 189 : 0), b => Assert.Equal(0, b));
        Assert.Equal(1, session.History.UndoCount);   // ONE step
    }

    [Theory]
    [InlineData("tiled")]
    [InlineData("cpu")]
    public void Undo_puts_back_the_very_same_surfaces_and_size_and_Redo_the_grown_ones(string kind)
    {
        var (session, layer, resizer) = Make(kind);
        Mark(layer.Surface, 3, 4);
        ILayerSurface original = layer.Surface;
        string before = Hash(session.Document);

        resizer.Resize(new CanvasSize(150, 120), CanvasAnchor.Center);
        ILayerSurface grown = layer.Surface;
        string after = Hash(session.Document);
        Assert.NotSame(original, grown);

        session.History.Undo();
        Assert.Same(original, layer.Surface);
        Assert.Equal(Start, session.Document.Size);
        Assert.Equal(before, Hash(session.Document));

        session.History.Redo();
        Assert.Same(grown, layer.Surface);
        Assert.Equal(new CanvasSize(150, 120), session.Document.Size);
        Assert.Equal(after, Hash(session.Document));
    }

    [Fact]
    public void Shrinking_cuts_pixels_outside_and_Undo_brings_them_back()
    {
        var (session, layer, resizer) = Make();
        Mark(layer.Surface, 90, 70, 111);   // will be cut
        Mark(layer.Surface, 5, 5, 222);     // will stay
        resizer.Resize(new CanvasSize(50, 40), CanvasAnchor.TopLeft);

        Assert.Equal((50, 40), (layer.Surface.Width, layer.Surface.Height));
        Assert.Equal(222, Px(layer.Surface, 5, 5)[0]);
        session.History.Undo();
        Assert.Equal(111, Px(layer.Surface, 90, 70)[0]);
        Assert.Equal(222, Px(layer.Surface, 5, 5)[0]);
    }

    [Fact]
    public void A_mask_gets_white_in_the_new_area_and_keeps_its_old_pixels()
    {
        ILayerSurfaceFactory factory = Factory("tiled");
        var (session, layer, resizer) = Make();
        ILayerSurface maskSurface = factory.Create(Start.Width, Start.Height);
        maskSurface.WritePixels(new PixelRect(0, 0, Start.Width, Start.Height), LayerMask.SolidPixels(Start.Width, Start.Height, MaskFill.HideAll));
        layer.Mask = new LayerMask(maskSurface);

        resizer.Resize(new CanvasSize(130, 100), CanvasAnchor.TopLeft);

        Assert.Equal((130, 100), (layer.Mask.Surface.Width, layer.Mask.Surface.Height));
        Assert.Equal(0, Px(layer.Mask.Surface, 50, 50)[0]);          // old part stays hidden (black)
        Assert.Equal(255, Px(layer.Mask.Surface, 120, 90)[0]);       // new part reveals (white)
        session.History.Undo();
        Assert.Same(maskSurface, layer.Mask.Surface);
    }

    [Fact]
    public void A_group_mask_is_resized_too()
    {
        var (session, _, resizer) = Make();
        var group = new LayerGroup(Guid.NewGuid(), "G");
        ILayerSurface ms = Factory("tiled").CreateOf(Start);
        group.Mask = new LayerMask(ms);
        session.Document.Tree.Insert(session.Document.Tree.Root, 1, group);

        resizer.Resize(new CanvasSize(120, 90), CanvasAnchor.Center);
        Assert.Equal((120, 90), (group.Mask!.Surface.Width, group.Mask.Surface.Height));
    }

    [Fact]
    public void Same_size_and_fitting_rectangles_are_NoChange_and_push_nothing()
    {
        var (session, _, resizer) = Make();
        Assert.Equal(CanvasResizeStatus.NoChange, resizer.Resize(Start, CanvasAnchor.Center).Status);
        Assert.Equal(CanvasResizeStatus.NoChange, resizer.EnsureContains(new PixelRect(1, 1, 5, 5)).Status);
        Assert.Equal(0, session.History.UndoCount);
    }

    [Theory]
    [InlineData(0, 10)]
    [InlineData(10, 0)]
    [InlineData(-5, 10)]
    [InlineData(CanvasPlanner.MaxSide + 1, 10)]
    public void Invalid_sizes_are_refused_and_nothing_changes(int w, int h)
    {
        var (session, layer, resizer) = Make();
        Assert.Equal(CanvasResizeStatus.InvalidSize, resizer.Resize(new CanvasSize(w, h), CanvasAnchor.TopLeft).Status);
        Assert.Equal(Start, session.Document.Size);
        Assert.Equal(Start.Width, layer.Surface.Width);
        Assert.Equal(0, session.History.UndoCount);
    }

    [Fact]
    public void A_plan_made_for_another_size_is_an_error()
    {
        var (_, _, resizer) = Make();
        Assert.Throws<ArgumentException>(() => resizer.Apply(CanvasPlanner.Anchored(new CanvasSize(5, 5), new CanvasSize(9, 9), CanvasAnchor.Top)));
    }

    [Fact]
    public void SizeChanged_is_raised_by_do_undo_and_redo_with_the_new_size()
    {
        var (session, _, resizer) = Make();
        var seen = new List<CanvasSize>();
        session.Document.SizeChanged += seen.Add;
        resizer.Resize(new CanvasSize(120, 90), CanvasAnchor.Top);
        session.History.Undo();
        session.History.Redo();
        Assert.Equal([new CanvasSize(120, 90), Start, new CanvasSize(120, 90)], seen);
    }

    [Fact]
    public void An_empty_tiled_layer_stays_empty_after_growing_to_the_maximum()
    {
        var (session, layer, resizer) = Make();
        Assert.Equal(CanvasResizeStatus.Done, resizer.Resize(new CanvasSize(CanvasPlanner.MaxSide, CanvasPlanner.MaxSide), CanvasAnchor.Center).Status);
        var tiled = Assert.IsType<TiledSurface>(layer.Surface);
        Assert.Equal(0, tiled.AllocatedTiles);
        Assert.True(session.History.TotalBytes < 1024 * 1024, "history must count resident tiles, not width × height × 4");
    }

    [Fact]
    public void Resizing_a_hundred_times_back_and_forth_is_reproducible()
    {
        string Run()
        {
            var (session, layer, resizer) = Make();
            layer.Surface.WritePixels(new PixelRect(10, 10, 30, 20), Solid(30, 20, 9, 99, 199));
            for (int i = 0; i < 100; i++)
            {
                var anchor = (CanvasAnchor)(i % 9);
                resizer.Resize(new CanvasSize(100 + (i * 7) % 40, 80 + (i * 5) % 30), anchor);
            }

            return Hash(session.Document) + session.Document.Size;
        }

        Assert.Equal(Run(), Run());
    }

    // ---------- artboards and the canvas ----------

    [Fact]
    public void Artboards_move_with_the_content_are_clipped_and_an_emptying_shrink_is_refused()
    {
        var (session, _, resizer) = Make();
        var boards = new ArtboardEditor(session.Document, session.History, Factory("tiled"));
        Artboard a = boards.Add(new PixelRect(10, 10, 30, 30), "A")!;
        Artboard b = boards.Add(new PixelRect(60, 40, 30, 30), "B")!;

        resizer.Resize(new CanvasSize(200, 160), CanvasAnchor.BottomRight);
        Assert.Equal(new PixelRect(110, 90, 30, 30), a.Bounds);
        Assert.Equal(new PixelRect(160, 120, 30, 30), b.Bounds);
        int stepsAfterGrow = session.History.UndoCount;

        // top-left shrink to 100 × 80: board A (110, 90) is completely outside -> refused, nothing changes
        CanvasResizeResult refused = resizer.Resize(new CanvasSize(100, 80), CanvasAnchor.TopLeft);
        Assert.Equal(CanvasResizeStatus.WouldEmptyArtboard, refused.Status);
        Assert.Equal(new CanvasSize(200, 160), session.Document.Size);
        Assert.Equal(stepsAfterGrow, session.History.UndoCount);
        Assert.Equal(new PixelRect(110, 90, 30, 30), a.Bounds);

        // a shrink that only cuts a corner of B clips B's rectangle; Undo gives the full rectangle back
        Assert.Equal(CanvasResizeStatus.Done, resizer.Resize(new CanvasSize(180, 150), CanvasAnchor.TopLeft).Status);
        Assert.Equal(new PixelRect(160, 120, 20, 30), b.Bounds);
        session.History.Undo();
        Assert.Equal(new PixelRect(160, 120, 30, 30), b.Bounds);
    }

    // ---------- undo groups ----------

    private sealed class Counter(string name, List<string> log, PixelRect? dirty = null) : IHistoryCommand
    {
        public string Name => name;

        public long SizeInBytes => 10;

        public PixelRect? DirtyRect => dirty;

        public void Undo() => log.Add("undo " + name);

        public void Redo() => log.Add("redo " + name);
    }

    [Fact]
    public void A_committed_group_is_ONE_step_that_undoes_backwards_and_redoes_forwards()
    {
        var history = new UndoStack();
        var log = new List<string>();
        int changed = 0;
        history.Changed += () => changed++;
        using (UndoGroup g = history.BeginGroup("both"))
        {
            history.Push(new Counter("a", log));
            history.Push(new Counter("b", log));
            Assert.Equal(0, history.UndoCount);   // collected, not on the stack yet
            Assert.Equal(0, changed);
            g.Commit();
        }

        Assert.Equal(1, history.UndoCount);
        Assert.Equal(1, changed);
        Assert.Equal("both", history.Top!.Name);
        history.Undo();
        history.Redo();
        Assert.Equal(["undo b", "undo a", "redo a", "redo b"], log);
    }

    [Fact]
    public void A_group_with_one_command_pushes_that_very_command_and_an_empty_group_pushes_nothing()
    {
        var history = new UndoStack();
        var single = new Counter("only", []);
        using (UndoGroup g = history.BeginGroup("x")) { history.Push(single); g.Commit(); }
        Assert.Same(single, history.Top);
        using (UndoGroup g = history.BeginGroup("empty")) g.Commit();
        Assert.Equal(1, history.UndoCount);
    }

    [Fact]
    public void Disposing_without_Commit_undoes_what_was_pushed_and_leaves_the_stack_alone()
    {
        var history = new UndoStack();
        var log = new List<string>();
        using (history.BeginGroup("never")) { history.Push(new Counter("a", log)); history.Push(new Counter("b", log)); }
        Assert.Equal(["undo b", "undo a"], log);
        Assert.Equal(0, history.UndoCount);
        Assert.False(history.IsGrouping);
    }

    [Fact]
    public void Groups_do_not_nest_and_Undo_Redo_Clear_are_refused_while_one_is_open()
    {
        var history = new UndoStack();
        history.Push(new Counter("first", []));
        using UndoGroup g = history.BeginGroup("open");
        Assert.Throws<InvalidOperationException>(() => history.BeginGroup("inner"));
        Assert.Throws<InvalidOperationException>(() => history.Undo());
        Assert.Throws<InvalidOperationException>(() => history.Redo());
        Assert.Throws<InvalidOperationException>(() => history.Clear());
        g.Commit();
        Assert.Throws<InvalidOperationException>(() => g.Commit());
    }

    [Fact]
    public void Committing_clears_Redo_and_the_dirty_rectangle_is_the_union_or_null()
    {
        var history = new UndoStack();
        history.Push(new Counter("old", []));
        history.Undo();
        Assert.True(history.CanRedo);

        using (UndoGroup g = history.BeginGroup("g"))
        {
            history.Push(new Counter("a", [], new PixelRect(0, 0, 10, 10)));
            history.Push(new Counter("b", [], new PixelRect(20, 20, 10, 10)));
            g.Commit();
        }

        Assert.False(history.CanRedo);
        Assert.Equal(new PixelRect(0, 0, 30, 30), history.Top!.DirtyRect);
        using (UndoGroup g = history.BeginGroup("h")) { history.Push(new Counter("c", [], new PixelRect(0, 0, 1, 1))); history.Push(new Counter("d", [])); g.Commit(); }
        Assert.Null(history.Top!.DirtyRect);   // one part does not know: refresh everything
    }

    // ---------- free artboards ----------

    [Fact]
    public void A_board_to_the_right_grows_the_canvas_keeps_everything_and_is_one_undo_step()
    {
        var (session, layer, _) = Make();
        Mark(layer.Surface, 4, 4);
        var free = new FreeArtboardEditor(session.Document, session.History, Factory("tiled"));

        FreeBoardResult r = free.Add(new PixelRect(150, 10, 60, 40), "Right", ArtboardBackground.White);

        Assert.True(r.Ok);
        Assert.Equal((0, 0), (r.OffsetX, r.OffsetY));
        Assert.Equal(new CanvasSize(210, 80), session.Document.Size);
        Assert.Equal(new PixelRect(150, 10, 60, 40), r.Board!.Bounds);
        Assert.Equal(200, Px(layer.Surface, 4, 4)[0]);
        Assert.Equal(1, session.History.UndoCount);
        Assert.Equal(210, r.Board.Group.Children.OfType<Layer>().Single().Surface.Width);   // the new board's layer has the NEW size

        session.History.Undo();
        Assert.Equal(Start, session.Document.Size);
        Assert.Equal(0, session.Document.Artboards.Count);
        Assert.Equal(Start.Width, layer.Surface.Width);
        session.History.Redo();
        Assert.Equal(new CanvasSize(210, 80), session.Document.Size);
        Assert.Equal(1, session.Document.Artboards.Count);
        Assert.Equal(new PixelRect(150, 10, 60, 40), session.Document.Artboards.Active[0].Bounds);
    }

    [Fact]
    public void A_board_to_the_left_and_top_shifts_the_old_content_and_the_other_boards()
    {
        var (session, layer, _) = Make();
        Mark(layer.Surface, 4, 4);
        var free = new FreeArtboardEditor(session.Document, session.History, Factory("tiled"));
        Artboard existing = free.Add(new PixelRect(10, 10, 20, 20), "Existing").Board!;

        FreeBoardResult r = free.Add(new PixelRect(-50, -30, 40, 20), "Corner");

        Assert.True(r.Ok);
        Assert.Equal((50, 30), (r.OffsetX, r.OffsetY));
        Assert.Equal(new CanvasSize(150, 110), session.Document.Size);
        Assert.Equal(new PixelRect(0, 0, 40, 20), r.Board!.Bounds);
        Assert.Equal(new PixelRect(60, 40, 20, 20), existing.Bounds);
        Assert.Equal(200, Px(layer.Surface, 54, 34)[0]);
        session.History.Undo();
        Assert.Equal(new PixelRect(10, 10, 20, 20), existing.Bounds);
        Assert.Equal(200, Px(layer.Surface, 4, 4)[0]);
    }

    [Fact]
    public void A_board_that_would_pass_MaxSide_is_refused_and_nothing_is_left_behind()
    {
        var (session, _, _) = Make();
        var free = new FreeArtboardEditor(session.Document, session.History, Factory("tiled"));

        FreeBoardResult r = free.Add(new PixelRect(0, 0, CanvasPlanner.MaxSide + 1, 10));

        Assert.False(r.Ok);
        Assert.Equal(CanvasResizeStatus.InvalidSize, r.Status);
        Assert.Equal(Start, session.Document.Size);
        Assert.Equal(0, session.History.UndoCount);
        Assert.False(session.History.IsGrouping);
        Assert.False(free.Add(PixelRect.Empty).Ok);
    }

    [Fact]
    public void Moving_a_board_past_the_edge_grows_the_canvas_and_a_locked_board_changes_nothing()
    {
        var (session, layer, _) = Make();
        var free = new FreeArtboardEditor(session.Document, session.History, Factory("tiled"));
        Artboard board = free.Add(new PixelRect(10, 10, 30, 30), "A").Board!;
        layer.Surface.WritePixels(new PixelRect(12, 12, 2, 2), Solid(2, 2, 1, 2, 3));
        int steps = session.History.UndoCount;

        FreeBoardResult moved = free.Move(board, 150, 0, withContent: false);
        Assert.True(moved.Ok);
        Assert.Equal(new PixelRect(160, 10, 30, 30), board.Bounds);
        Assert.Equal(new CanvasSize(190, 80), session.Document.Size);
        Assert.Equal(steps + 1, session.History.UndoCount);   // growth + move = one step

        session.History.Undo();
        Assert.Equal(new PixelRect(10, 10, 30, 30), board.Bounds);
        Assert.Equal(Start, session.Document.Size);

        free.Boards.SetLocked(board, true);
        int before = session.History.UndoCount;
        Assert.False(free.Move(board, 500, 0).Ok);
        Assert.Equal(Start, session.Document.Size);
        Assert.Equal(before, session.History.UndoCount);
    }

    [Fact]
    public void FitCanvasToBoards_trims_to_the_union_and_Undo_restores_pixels_outside()
    {
        var (session, layer, _) = Make();
        var free = new FreeArtboardEditor(session.Document, session.History, Factory("tiled"));
        free.Add(new PixelRect(20, 10, 30, 20), "A");
        free.Add(new PixelRect(70, 30, 40, 30), "B");
        Mark(layer.Surface, 90, 70, 77);

        CanvasResizeResult fit = free.FitCanvasToBoards(margin: 5);

        Assert.Equal(CanvasResizeStatus.Done, fit.Status);
        Assert.Equal(new CanvasSize(100, 60), session.Document.Size);   // union (20,10)-(110,60) inflated by 5 = (15,5)-(115,65) -> 100 × 60
        Assert.Equal((-15, -5), (fit.OffsetX, fit.OffsetY));
        Assert.Equal(new PixelRect(5, 5, 30, 20), session.Document.Artboards.Active[0].Bounds);
        session.History.Undo();
        Assert.Equal(77, Px(layer.Surface, 90, 70)[0]);
        Assert.Equal(CanvasResizeStatus.NoArtboards, new FreeArtboardEditor(Make().Session.Document, new UndoStack(), Factory("tiled")).FitCanvasToBoards().Status);
    }

    [Fact]
    public void Painting_after_growing_works_on_the_new_surface_and_undo_of_older_strokes_still_fits()
    {
        var (session, layer, _) = Make();
        var free = new FreeArtboardEditor(session.Document, session.History, Factory("tiled"));
        var patch = new PixelPatchCommand("stroke", layer.Surface, new PixelRect(2, 2, 3, 3), new byte[36], Solid(3, 3, 5, 6, 7));
        layer.Surface.WritePixels(new PixelRect(2, 2, 3, 3), Solid(3, 3, 5, 6, 7));
        session.History.Push(patch);

        free.Add(new PixelRect(120, 0, 30, 30));
        layer.Surface.WritePixels(new PixelRect(130, 5, 1, 1), [9, 9, 9, 255]);   // inside the new area: only legal because the surface grew
        Assert.Equal(9, Px(layer.Surface, 130, 5)[0]);

        session.History.Undo();   // the board
        session.History.Undo();   // the old stroke: its patch points at the ORIGINAL surface object, which Undo of the resize put back
        Assert.Equal(0, Px(layer.Surface, 3, 3)[3]);
    }

    // ---------- selection ----------

    [Fact]
    public void SelectionState_Resize_drops_the_selection_and_takes_the_new_size()
    {
        var history = new UndoStack();
        var selection = new SelectionState(100, 80, history);
        selection.SelectAll();
        int raised = 0;
        selection.Changed += () => raised++;
        selection.Resize(150, 120);
        Assert.Null(selection.Current);
        Assert.Equal((150, 120), (selection.Width, selection.Height));
        Assert.Equal(1, raised);
        Assert.Throws<ArgumentOutOfRangeException>(() => selection.Resize(0, 5));
    }
}

internal static class SurfaceFactoryExtensions
{
    public static ILayerSurface CreateOf(this ILayerSurfaceFactory factory, CanvasSize size) => factory.Create(size.Width, size.Height);
}

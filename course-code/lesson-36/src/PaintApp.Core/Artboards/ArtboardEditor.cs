using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Artboards;

/// <summary>
/// The only place that changes artboards on behalf of the user. Every operation is a Memento: capture the state, change it,
/// capture again, push ONE command that can put either state back. (Same idea as <see cref="ChildrenSnapshotCommand"/>, widened to the
/// board list, board facts, the active node and, for "move with content", the pixel patches.) A new operation is a new way to change the state;
/// the command never changes.
/// </summary>
public sealed class ArtboardEditor(PaintDocument document, UndoStack history, ILayerSurfaceFactory factory, SurfaceRowOrder order = SurfaceRowOrder.TopFirst)
{
    private PixelRect Canvas => new(0, 0, document.Size.Width, document.Size.Height);

    private ArtboardSet Set => document.Artboards;

    private LayerGroup Root => document.Tree.Root;

    /// <summary>New empty board on top, with one empty layer inside so there is something to paint on. Null if the rectangle misses the canvas.</summary>
    public Artboard? Add(PixelRect bounds, string? name = null, ArtboardBackground? background = null)
    {
        PixelRect rect = bounds.Intersect(Canvas);
        if (rect.IsEmpty) return null;

        ArtboardState before = ArtboardState.Capture(document);
        var group = new LayerGroup(Guid.NewGuid(), UniqueName(name)) { PassThrough = false };
        var layer = new Layer(Guid.NewGuid(), "Layer 1", factory.Create(document.Size.Width, document.Size.Height));
        group.InsertChild(0, layer);
        Root.InsertChild(Root.Children.Count, group);
        var board = new Artboard(group, rect, background ?? ArtboardBackground.Transparent);
        Set.Add(board);
        document.ActiveNodeId = layer.Id;
        Finish("Add artboard", before, [], 0);
        return board;
    }

    /// <summary>
    /// "Artboard from Layers" (Adobe's name): wraps top-level nodes into a new board placed where the topmost of them was.
    /// <paramref name="bounds"/> null = the union of the pixels that are not transparent. Refuses (null) nodes that are not direct
    /// children of the root, nodes that already are boards, an empty list, or content that is completely empty.
    /// </summary>
    public Artboard? FromNodes(IReadOnlyList<ILayerNode> nodes, string? name = null, PixelRect? bounds = null, ArtboardBackground? background = null)
    {
        if (nodes.Count == 0) return null;
        var indices = new List<int>();
        foreach (ILayerNode node in nodes)
        {
            int index = IndexInRoot(node);
            if (index < 0 || indices.Contains(index) || Set.Of(node) is not null) return null;
            indices.Add(index);
        }

        PixelRect rect = bounds ?? ContentBounds(nodes);
        rect = rect.Intersect(Canvas);
        if (rect.IsEmpty) return null;

        indices.Sort();
        ArtboardState before = ArtboardState.Capture(document);
        ILayerNode[] ordered = [.. indices.Select(i => Root.Children[i])];
        var group = new LayerGroup(Guid.NewGuid(), UniqueName(name)) { PassThrough = false };
        group.SetChildren(ordered);

        List<ILayerNode> rest = [.. Root.Children.Where(c => !ordered.Any(o => ReferenceEquals(o, c)))];
        rest.Insert(indices[^1] - (indices.Count - 1), group);
        Root.SetChildren(rest);

        var board = new Artboard(group, rect, background ?? ArtboardBackground.Transparent);
        Set.Add(board);
        Finish("Artboard from layers", before, [], 0);
        return board;
    }

    /// <summary>Deletes a board with everything inside it. Refused when no pixel layer would remain (the document rule of lesson 17).</summary>
    public bool Remove(Artboard board)
    {
        if (Set.Of(board.Group) is null) return false;
        if (!document.Tree.Layers().Any(l => !LayerTree.IsSelfOrAncestor(board.Group, l))) return false;

        ArtboardState before = ArtboardState.Capture(document);
        Root.SetChildren(Root.Children.Where(c => !ReferenceEquals(c, board.Group)));
        Set.ReplaceAll(Set.All.Where(b => !ReferenceEquals(b, board)));
        if (document.ActiveNodeId is { } id && !document.Tree.Nodes().Any(n => n.Id == id))
            document.ActiveNodeId = document.Tree.Layers().First().Id;
        Finish("Delete artboard", before, [], LayerTree.DeepBytes(board.Group));
        return true;
    }

    public bool Rename(Artboard board, string name)
    {
        string trimmed = name.Trim();
        if (trimmed.Length == 0 || trimmed == board.Name || Set.Of(board.Group) is null) return false;
        return Change("Rename artboard", () => board.Group.Name = trimmed);
    }

    public bool SetBackground(Artboard board, ArtboardBackground background)
    {
        if (board.Background == background || Set.Of(board.Group) is null) return false;
        return Change("Artboard background", () => board.Background = background);
    }

    public bool SetLocked(Artboard board, bool locked)
    {
        if (board.Locked == locked || Set.Of(board.Group) is null) return false;
        return Change("Lock artboard", () => board.Locked = locked);
    }

    /// <summary>
    /// Changes the rectangle only; no pixel is touched. Content outside the new rectangle is kept (just not shown), so growing the board
    /// again brings it back. Refused when locked, empty after clipping to the canvas, or unchanged.
    /// </summary>
    public bool Resize(Artboard board, PixelRect bounds)
    {
        PixelRect rect = bounds.Intersect(Canvas);
        if (board.Locked || rect.IsEmpty || rect == board.Bounds || Set.Of(board.Group) is null) return false;
        return Change("Resize artboard", () => board.Bounds = rect);
    }

    /// <summary>
    /// Moves a board by (dx, dy) clamped so it stays on the canvas. <paramref name="withContent"/> also moves the pixels of its layers
    /// that lie inside the old rectangle (Photoshop moves an artboard WITH its layers). Refused when locked, when nothing would move,
    /// or (with content) when the board holds a mask: moving masks is not part of this lesson.
    /// </summary>
    public bool Move(Artboard board, int dx, int dy, bool withContent = true) =>
        MoveMany("Move artboard", [(board, dx, dy)], withContent);

    /// <summary>
    /// Arranges all active boards in rows (<see cref="ArtboardGeometry.Row"/>, origin = (gap, gap)) as ONE undo step.
    /// Refused if a board is locked or the result would leave the canvas.
    /// </summary>
    public bool Arrange(int gap, int wrapWidth, bool withContent = true)
    {
        IReadOnlyList<Artboard> boards = Set.Active;
        if (boards.Count == 0) return false;
        PixelRect[] target = ArtboardGeometry.Row([.. boards.Select(b => b.Bounds)], gap, gap, gap, wrapWidth);
        if (target.Any(t => t.Right > document.Size.Width || t.Bottom > document.Size.Height)) return false;

        var moves = new List<(Artboard, int, int)>();
        for (int i = 0; i < boards.Count; i++) moves.Add((boards[i], target[i].X - boards[i].Bounds.X, target[i].Y - boards[i].Bounds.Y));
        return MoveMany("Arrange artboards", moves, withContent);
    }

    private bool MoveMany(string name, IReadOnlyList<(Artboard Board, int Dx, int Dy)> moves, bool withContent)
    {
        var plan = new List<(Artboard Board, int Dx, int Dy)>();
        foreach ((Artboard board, int dx, int dy) in moves)
        {
            if (board.Locked || Set.Of(board.Group) is null) return false;
            (int cx, int cy) = ArtboardGeometry.ClampShift(board.Bounds, dx, dy, document.Size.Width, document.Size.Height);
            if (cx == 0 && cy == 0) continue;
            if (withContent && HasMask(board.Group)) return false;
            plan.Add((board, cx, cy));
        }

        if (plan.Count == 0) return false;

        ArtboardState before = ArtboardState.Capture(document);
        var patches = new List<PixelPatch>();
        foreach ((Artboard board, int dx, int dy) in plan)
        {
            if (withContent)
            {
                foreach (Layer layer in LayersOf(board.Group))
                {
                    if (MovePixels(layer.Surface, board.Bounds, dx, dy) is { } patch) patches.Add(patch);
                }
            }

            board.Bounds = new PixelRect(board.Bounds.X + dx, board.Bounds.Y + dy, board.Bounds.Width, board.Bounds.Height);
        }

        Finish(name, before, patches, 0);
        return true;
    }

    /// <summary>Hole and drop on one surface: the source rectangle is cut out, then pasted shifted over what remains (the rule of <c>LayerTransform</c>).</summary>
    private PixelPatch? MovePixels(ILayerSurface surface, PixelRect source, int dx, int dy)
    {
        var target = new PixelRect(source.X + dx, source.Y + dy, source.Width, source.Height);
        PixelRect region = source.Union(target);
        byte[] before = PixelRows.Convert(surface.ReadPixels(region), region.Width, region.Height, order);
        byte[] after = (byte[])before.Clone();

        byte[] lifted = new byte[source.Width * source.Height * 4];
        for (int row = 0; row < source.Height; row++)
        {
            int from = ((source.Y - region.Y + row) * region.Width + (source.X - region.X)) * 4;
            Buffer.BlockCopy(before, from, lifted, row * source.Width * 4, source.Width * 4);
            Array.Clear(after, from, source.Width * 4);
        }

        for (int row = 0; row < source.Height; row++)
        {
            for (int col = 0; col < source.Width; col++)
            {
                int m = (row * source.Width + col) * 4;
                int a = ((target.Y - region.Y + row) * region.Width + (target.X - region.X + col)) * 4;
                byte inverseAlpha = (byte)(255 - lifted[m + 3]);
                for (int c = 0; c < 4; c++)
                    after[a + c] = (byte)Math.Min(255, lifted[m + c] + SelectionMask.Mul(after[a + c], inverseAlpha));
            }
        }

        if (before.AsSpan().SequenceEqual(after)) return null;
        byte[] beforeInOrder = PixelRows.Convert(before, region.Width, region.Height, order);
        byte[] afterInOrder = PixelRows.Convert(after, region.Width, region.Height, order);
        surface.WritePixels(region, afterInOrder);
        return new PixelPatch(surface, region, beforeInOrder, afterInOrder);
    }

    private bool Change(string name, Action apply)
    {
        ArtboardState before = ArtboardState.Capture(document);
        apply();
        Finish(name, before, [], 0);
        return true;
    }

    private void Finish(string name, ArtboardState before, IReadOnlyList<PixelPatch> patches, long retainedBytes)
    {
        ArtboardState after = ArtboardState.Capture(document);
        history.Push(new ArtboardCommand(name, document, before, after, patches, retainedBytes));
        document.Tree.NotifyChanged();
        Set.NotifyChanged();
    }

    private string UniqueName(string? wanted)
    {
        if (!string.IsNullOrWhiteSpace(wanted)) return wanted.Trim();
        var used = new HashSet<string>(document.Tree.Nodes().Select(n => n.Name));
        int n = 1;
        while (used.Contains($"Artboard {n}")) n++;
        return $"Artboard {n}";
    }

    private int IndexInRoot(ILayerNode node)
    {
        for (int i = 0; i < Root.Children.Count; i++)
        {
            if (ReferenceEquals(Root.Children[i], node)) return i;
        }

        return -1;
    }

    private PixelRect ContentBounds(IEnumerable<ILayerNode> nodes)
    {
        PixelRect result = PixelRect.Empty;
        foreach (ILayerNode node in nodes)
        {
            IEnumerable<Layer> layers = node is Layer layer ? [layer] : LayersOf((LayerGroup)node);
            foreach (Layer l in layers) result = result.Union(OpaqueBounds(l.Surface));
        }

        return result;
    }

    private PixelRect OpaqueBounds(ILayerSurface surface)
    {
        int w = surface.Width;
        int h = surface.Height;
        byte[] px = PixelRows.Convert(surface.ReadPixels(new PixelRect(0, 0, w, h)), w, h, order);
        int minX = w, minY = h, maxX = -1, maxY = -1;
        for (int y = 0; y < h; y++)
        {
            for (int x = 0; x < w; x++)
            {
                if (px[(y * w + x) * 4 + 3] == 0) continue;
                minX = Math.Min(minX, x);
                maxX = Math.Max(maxX, x);
                minY = Math.Min(minY, y);
                maxY = Math.Max(maxY, y);
            }
        }

        return maxX < 0 ? PixelRect.Empty : new PixelRect(minX, minY, maxX - minX + 1, maxY - minY + 1);
    }

    private static IEnumerable<Layer> LayersOf(LayerGroup group)
    {
        foreach (ILayerNode child in group.Children)
        {
            if (child is Layer layer) yield return layer;
            else if (child is LayerGroup inner)
            {
                foreach (Layer deeper in LayersOf(inner)) yield return deeper;
            }
        }
    }

    private static bool HasMask(LayerGroup group) =>
        group.Mask is not null || group.Children.Any(c => c.Mask is not null || (c is LayerGroup g && HasMask(g)));
}

/// <summary>Pixels of one surface before and after a change, in the surface's own row order.</summary>
internal sealed record PixelPatch(IPixelSurface Surface, PixelRect Rect, byte[] Before, byte[] After);

internal sealed record BoardState(Artboard Board, string Name, PixelRect Bounds, ArtboardBackground Background, bool Locked);

/// <summary>Everything an artboard operation can change, except pixels: the root's child list, the boards and their facts, and which node is active.</summary>
internal sealed record ArtboardState(ILayerNode[] RootChildren, BoardState[] Boards, Guid? ActiveNode)
{
    public static ArtboardState Capture(PaintDocument document) => new(
        [.. document.Tree.Root.Children],
        [.. document.Artboards.All.Select(b => new BoardState(b, b.Name, b.Bounds, b.Background, b.Locked))],
        document.ActiveNodeId);

    public void Restore(PaintDocument document)
    {
        document.Tree.Root.SetChildren(RootChildren);
        document.Artboards.ReplaceAll(Boards.Select(s => s.Board));
        foreach (BoardState s in Boards)
        {
            s.Board.Group.Name = s.Name;
            s.Board.Bounds = s.Bounds;
            s.Board.Background = s.Background;
            s.Board.Locked = s.Locked;
        }

        document.ActiveNodeId = ActiveNode;
    }
}

internal sealed class ArtboardCommand(
    string name, PaintDocument document, ArtboardState before, ArtboardState after, IReadOnlyList<PixelPatch> patches, long retainedBytes) : IHistoryCommand
{
    public string Name => name;

    public long SizeInBytes => retainedBytes + patches.Sum(p => (long)p.Before.Length + p.After.Length);

    public void Undo()
    {
        for (int i = patches.Count - 1; i >= 0; i--) patches[i].Surface.WritePixels(patches[i].Rect, patches[i].Before);
        before.Restore(document);
        Notify();
    }

    public void Redo()
    {
        foreach (PixelPatch p in patches) p.Surface.WritePixels(p.Rect, p.After);
        after.Restore(document);
        Notify();
    }

    private void Notify()
    {
        document.Tree.NotifyChanged();
        document.Artboards.NotifyChanged();
    }
}

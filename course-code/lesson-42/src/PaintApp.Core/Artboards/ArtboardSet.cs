using PaintApp.Core.Layers;

namespace PaintApp.Core.Artboards;

/// <summary>
/// All artboards of a document. The set only REMEMBERS the three extra facts of each board; whether a board is "alive" is derived from the
/// layer tree: a board is <b>active</b> when its group is a direct child of the root. Consequences (all tested):
/// deleting the group in the Layers panel makes the board vanish, and undoing that delete brings it back with no extra code;
/// dragging the group into another group turns the board off (artboards cannot nest, as in Photoshop) and it keeps its size for when it returns.
/// </summary>
public sealed class ArtboardSet(LayerTree tree)
{
    private readonly List<Artboard> _all = [];

    /// <summary>Raised after any change made through <see cref="ArtboardEditor"/>, including undo and redo.</summary>
    public event Action? Changed;

    /// <summary>Everything remembered, including boards whose group is currently not at the top level.</summary>
    internal IReadOnlyList<Artboard> All => _all;

    /// <summary>Active boards, bottom to top (the order of their groups in the tree = the drawing order).</summary>
    public IReadOnlyList<Artboard> Active
    {
        get
        {
            var result = new List<Artboard>();
            foreach (ILayerNode node in tree.Root.Children)
            {
                if (node is LayerGroup group && Find(group.Id) is { } board) result.Add(board);
            }

            return result;
        }
    }

    public int Count => Active.Count;

    public Artboard? Find(Guid groupId) => _all.FirstOrDefault(b => b.Id == groupId);

    /// <summary>The active board with this group, or null.</summary>
    public Artboard? Of(ILayerNode node) =>
        tree.Root.Children.Any(c => ReferenceEquals(c, node)) ? Find(node.Id) : null;

    /// <summary>The topmost visible active board under the point (canvas pixels), or null. Hidden boards cannot be hit.</summary>
    public Artboard? At(int x, int y)
    {
        IReadOnlyList<Artboard> active = Active;
        for (int i = active.Count - 1; i >= 0; i--)
        {
            Artboard board = active[i];
            if (!board.Group.Visible) continue;
            var r = board.Bounds;
            if (x >= r.X && x < r.Right && y >= r.Y && y < r.Bottom) return board;
        }

        return null;
    }

    internal void ReplaceAll(IEnumerable<Artboard> boards)
    {
        Artboard[] copy = [.. boards];
        _all.Clear();
        _all.AddRange(copy);
    }

    internal void Add(Artboard board) => _all.Add(board);

    internal void NotifyChanged() => Changed?.Invoke();
}

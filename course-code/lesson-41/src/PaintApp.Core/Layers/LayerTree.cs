namespace PaintApp.Core.Layers;

/// <summary>
/// The document structure with groups: a tree whose root is a plain group (the canvas itself; the root's own opacity, mask and
/// mode are ignored). Like <see cref="LayerStack"/> it only changes structure and knows nothing about undo:
/// <see cref="LayerTreeEditor"/> is the class that pushes history commands.
/// </summary>
public sealed class LayerTree
{
    public LayerTree() => Root = new LayerGroup(Guid.NewGuid(), "Root") { PassThrough = false };

    public LayerGroup Root { get; }

    public event Action? Changed;

    /// <summary>Every node below the root, parent before its children, each group's children bottom to top.</summary>
    public IEnumerable<ILayerNode> Nodes() => Walk(Root);

    public IEnumerable<Layer> Layers() => Nodes().OfType<Layer>();

    private static IEnumerable<ILayerNode> Walk(LayerGroup group)
    {
        foreach (ILayerNode child in group.Children)
        {
            yield return child;
            if (child is LayerGroup inner)
            {
                foreach (ILayerNode deeper in Walk(inner)) yield return deeper;
            }
        }
    }

    public bool Contains(ILayerNode node) => Nodes().Any(n => ReferenceEquals(n, node));

    /// <summary>The group that directly holds <paramref name="node"/>; null for the root and for nodes that are not in the tree.</summary>
    public LayerGroup? ParentOf(ILayerNode node)
    {
        if (ReferenceEquals(node, Root)) return null;
        if (Root.Children.Any(c => ReferenceEquals(c, node))) return Root;
        return Nodes().OfType<LayerGroup>().FirstOrDefault(g => g.Children.Any(c => ReferenceEquals(c, node)));
    }

    /// <summary>True when <paramref name="node"/> is <paramref name="ancestor"/> itself or lies anywhere below it.</summary>
    public static bool IsSelfOrAncestor(ILayerNode ancestor, ILayerNode node)
    {
        if (ReferenceEquals(ancestor, node)) return true;
        return ancestor is LayerGroup group && group.Children.Any(child => IsSelfOrAncestor(child, node));
    }

    public void Insert(LayerGroup parent, int index, ILayerNode node)
    {
        ArgumentNullException.ThrowIfNull(parent);
        ArgumentNullException.ThrowIfNull(node);
        if (!ReferenceEquals(parent, Root) && !Contains(parent)) throw new InvalidOperationException("The parent group is not in the tree.");
        if (ReferenceEquals(node, Root) || Contains(node)) throw new InvalidOperationException("The node is already in the tree.");
        if (index < 0 || index > parent.Children.Count) throw new ArgumentOutOfRangeException(nameof(index));

        parent.InsertChild(index, node);
        Changed?.Invoke();
    }

    public (LayerGroup Parent, int Index) Remove(ILayerNode node)
    {
        LayerGroup parent = ParentOf(node) ?? throw new InvalidOperationException("The node is not in the tree (or it is the root).");
        int index = IndexIn(parent, node);
        parent.RemoveChildAt(index);
        Changed?.Invoke();
        return (parent, index);
    }

    /// <summary>Moves a node to <paramref name="index"/> of <paramref name="newParent"/> (index counted AFTER the node was taken out). A group cannot move into itself or its own descendants.</summary>
    public void Move(ILayerNode node, LayerGroup newParent, int index)
    {
        LayerGroup oldParent = ParentOf(node) ?? throw new InvalidOperationException("The node is not in the tree (or it is the root).");
        if (!ReferenceEquals(newParent, Root) && !Contains(newParent)) throw new InvalidOperationException("The target group is not in the tree.");
        if (IsSelfOrAncestor(node, newParent)) throw new InvalidOperationException("A group cannot be moved into itself.");

        int count = ReferenceEquals(oldParent, newParent) ? newParent.Children.Count - 1 : newParent.Children.Count;
        if (index < 0 || index > count) throw new ArgumentOutOfRangeException(nameof(index));

        oldParent.RemoveChildAt(IndexIn(oldParent, node));
        newParent.InsertChild(index, node);
        Changed?.Invoke();
    }

    /// <summary>Tells listeners that a property (name, opacity, mask...) changed.</summary>
    public void NotifyChanged() => Changed?.Invoke();

    /// <summary>Pixel memory held by a node and everything below it (layers and masks, RGBA8). Used for the undo memory budget.</summary>
    public static long DeepBytes(ILayerNode node)
    {
        long bytes = node.Mask is { } mask ? SurfaceBytes(mask.Surface) : 0;
        switch (node)
        {
            case Layer layer:
                bytes += SurfaceBytes(layer.Surface);
                break;
            case LayerGroup group:
                foreach (ILayerNode child in group.Children) bytes += DeepBytes(child);
                break;
        }

        return bytes;
    }

    public static long SurfaceBytes(ILayerSurface surface) => (long)surface.Width * surface.Height * 4;

    private static int IndexIn(LayerGroup parent, ILayerNode node)
    {
        for (int i = 0; i < parent.Children.Count; i++)
        {
            if (ReferenceEquals(parent.Children[i], node)) return i;
        }

        return -1;
    }
}

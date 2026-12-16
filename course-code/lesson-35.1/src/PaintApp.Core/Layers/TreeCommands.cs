using PaintApp.Core.History;

namespace PaintApp.Core.Layers;

/// <summary>The children of ONE group before and after an edit.</summary>
public sealed record ChildrenChange(LayerGroup Group, ILayerNode[] Before, ILayerNode[] After);

/// <summary>
/// One command for every structural edit (add, delete, move, group, ungroup): it remembers the child list of each group that changed,
/// before and after (the Memento pattern). Undo puts the old lists back, Redo the new ones. Nodes are kept by reference, so a deleted
/// layer keeps its pixels inside the command. Because there is only one kind of command, a new structural edit is just a new way to
/// build the lists; history never changes.
/// </summary>
public sealed class ChildrenSnapshotCommand(string name, LayerTree tree, IReadOnlyList<ChildrenChange> changes, long retainedBytes = 0) : IHistoryCommand
{
    public string Name => name;

    /// <summary>Pixel memory that only this command keeps alive (for a delete: the deleted subtree).</summary>
    public long SizeInBytes => retainedBytes;

    public void Undo()
    {
        for (int i = changes.Count - 1; i >= 0; i--) changes[i].Group.SetChildren(changes[i].Before);
        tree.NotifyChanged();
    }

    public void Redo()
    {
        foreach (ChildrenChange change in changes) change.Group.SetChildren(change.After);
        tree.NotifyChanged();
    }
}

/// <summary>Adds, removes or replaces the mask of a node.</summary>
public sealed class MaskCommand(string name, LayerTree tree, ILayerNode node, LayerMask? before, LayerMask? after) : IHistoryCommand
{
    public string Name => name;

    public long SizeInBytes =>
        (before is null ? 0 : LayerTree.SurfaceBytes(before.Surface)) + (after is null ? 0 : LayerTree.SurfaceBytes(after.Surface));

    public void Undo()
    {
        node.Mask = before;
        tree.NotifyChanged();
    }

    public void Redo()
    {
        node.Mask = after;
        tree.NotifyChanged();
    }
}

/// <summary>Changes one value (opacity, visibility, mode, Pass Through, mask enabled, name) and remembers the old one.</summary>
public sealed class TreePropertyCommand<T>(string name, LayerTree tree, Action<T> set, T oldValue, T newValue) : IHistoryCommand
{
    public string Name => name;

    public long SizeInBytes => 0;

    public void Undo()
    {
        set(oldValue);
        tree.NotifyChanged();
    }

    public void Redo()
    {
        set(newValue);
        tree.NotifyChanged();
    }
}

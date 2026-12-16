using System.Numerics;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;

namespace PaintApp.Core.Layers;

/// <summary>
/// The only place that changes the layer tree on behalf of the user (the tree twin of <see cref="LayerEditor"/>): it applies the change
/// AND pushes the undo command. Structural edits are applied by calling the command's own <c>Redo()</c>, so "do" and "redo" can never
/// disagree.
/// </summary>
public sealed class LayerTreeEditor(LayerTree tree, UndoStack history, ILayerSurfaceFactory factory, CanvasSize size)
{
    private int _layerCounter;
    private int _groupCounter;

    public LayerTree Tree => tree;

    public Layer AddLayer(LayerGroup? parent = null, int? index = null, string? name = null)
    {
        var layer = new Layer(Guid.NewGuid(), name ?? $"Layer {++_layerCounter}", factory.Create(size.Width, size.Height));
        Insert(parent ?? tree.Root, index, layer, "Add layer");
        return layer;
    }

    public LayerGroup AddGroup(LayerGroup? parent = null, int? index = null, string? name = null)
    {
        var group = new LayerGroup(Guid.NewGuid(), name ?? $"Group {++_groupCounter}");
        Insert(parent ?? tree.Root, index, group, "Add group");
        return group;
    }

    private void Insert(LayerGroup parent, int? index, ILayerNode node, string commandName)
    {
        if (!IsUsableParent(parent)) throw new ArgumentException("The parent group is not in the tree.", nameof(parent));

        List<ILayerNode> before = [.. parent.Children];
        List<ILayerNode> after = [.. before];
        after.Insert(Math.Clamp(index ?? before.Count, 0, before.Count), node);
        Run(commandName, [new ChildrenChange(parent, [.. before], [.. after])]);
    }

    /// <summary>Deletes a node and everything inside it. A document keeps at least one pixel layer, so a delete that would remove the last one is refused.</summary>
    public bool Delete(ILayerNode node)
    {
        LayerGroup? parent = tree.ParentOf(node);
        if (parent is null) return false;
        if (!tree.Layers().Any(layer => !LayerTree.IsSelfOrAncestor(node, layer))) return false;

        List<ILayerNode> before = [.. parent.Children];
        List<ILayerNode> after = [.. before.Where(n => !ReferenceEquals(n, node))];
        Run("Delete", [new ChildrenChange(parent, [.. before], [.. after])], LayerTree.DeepBytes(node));
        return true;
    }

    /// <summary>Moves a node to <paramref name="index"/> of <paramref name="newParent"/> (index counted after taking the node out; clamped). False when nothing moved or the move is illegal.</summary>
    public bool Move(ILayerNode node, LayerGroup newParent, int index)
    {
        LayerGroup? oldParent = tree.ParentOf(node);
        if (oldParent is null || !IsUsableParent(newParent) || LayerTree.IsSelfOrAncestor(node, newParent)) return false;

        List<ILayerNode> oldBefore = [.. oldParent.Children];
        int oldIndex = oldBefore.FindIndex(n => ReferenceEquals(n, node));

        if (ReferenceEquals(oldParent, newParent))
        {
            List<ILayerNode> after = [.. oldBefore];
            after.RemoveAt(oldIndex);
            int at = Math.Clamp(index, 0, after.Count);
            if (at == oldIndex) return false;
            after.Insert(at, node);
            Run("Move", [new ChildrenChange(oldParent, [.. oldBefore], [.. after])]);
            return true;
        }

        List<ILayerNode> oldAfter = [.. oldBefore];
        oldAfter.RemoveAt(oldIndex);
        List<ILayerNode> newBefore = [.. newParent.Children];
        List<ILayerNode> newAfter = [.. newBefore];
        newAfter.Insert(Math.Clamp(index, 0, newBefore.Count), node);
        Run("Move", [new ChildrenChange(oldParent, [.. oldBefore], [.. oldAfter]), new ChildrenChange(newParent, [.. newBefore], [.. newAfter])]);
        return true;
    }

    /// <summary>
    /// Puts the nodes into a NEW group. They must be distinct, in the tree and share one parent. They keep their relative order and
    /// the group takes the place of the topmost of them. Returns null when the request is illegal.
    /// </summary>
    public LayerGroup? Group(IReadOnlyList<ILayerNode> nodes, string? name = null)
    {
        if (nodes.Count == 0) return null;

        LayerGroup? parent = tree.ParentOf(nodes[0]);
        if (parent is null || nodes.Any(n => !ReferenceEquals(tree.ParentOf(n), parent))) return null;

        List<ILayerNode> before = [.. parent.Children];
        List<ILayerNode> picked = [.. before.Where(n => nodes.Any(p => ReferenceEquals(p, n)))];   // stack order, no duplicates
        int top = before.FindIndex(n => ReferenceEquals(n, picked[^1]));

        List<ILayerNode> after = [.. before.Where(n => !picked.Any(p => ReferenceEquals(p, n)))];
        var group = new LayerGroup(Guid.NewGuid(), name ?? $"Group {++_groupCounter}");
        after.Insert(top - (picked.Count - 1), group);   // that many unpicked nodes lie below the topmost picked one

        Run("Group", [new ChildrenChange(parent, [.. before], [.. after]), new ChildrenChange(group, [], [.. picked])]);
        return group;
    }

    /// <summary>
    /// Replaces a group by its children (same order, same place). The group's own opacity, mask and mode are lost; the picture changes
    /// unless the group had default attributes (W3C: group invariance holds only for default attributes).
    /// </summary>
    public bool Ungroup(LayerGroup group)
    {
        LayerGroup? parent = tree.ParentOf(group);
        if (parent is null) return false;

        List<ILayerNode> before = [.. parent.Children];
        int at = before.FindIndex(n => ReferenceEquals(n, group));
        List<ILayerNode> after = [.. before];
        after.RemoveAt(at);
        after.InsertRange(at, group.Children);

        Run("Ungroup", [new ChildrenChange(parent, [.. before], [.. after]), new ChildrenChange(group, [.. group.Children], [])]);
        return true;
    }

    // ----- properties -----

    public void SetVisible(ILayerNode node, bool value) => Set("Visibility", node.Visible, value, v => node.Visible = v);

    public void SetOpacity(ILayerNode node, float value) => Set("Opacity", node.Opacity, Math.Clamp(value, 0f, 1f), v => node.Opacity = v);

    public void SetBlendMode(ILayerNode node, BlendMode value) => Set("Blend mode", node.BlendMode, value, v => node.BlendMode = v);

    public void SetPassThrough(LayerGroup group, bool value) => Set("Pass Through", group.PassThrough, value, v => group.PassThrough = v);

    public void Rename(ILayerNode node, string value) => Set("Rename", node.Name, value, v => node.Name = v);

    public void SetMaskEnabled(ILayerNode node, bool value)
    {
        if (node.Mask is { } mask) Set("Mask on/off", mask.Enabled, value, v => mask.Enabled = v);
    }

    // ----- masks -----

    /// <summary>Gives the node a new all-white (or all-black) mask. Returns null if it already has one or is not in the tree.</summary>
    public LayerMask? AddMask(ILayerNode node, MaskFill fill = MaskFill.RevealAll)
    {
        if (node.Mask is not null || !tree.Contains(node)) return null;

        ILayerSurface surface = factory.Create(size.Width, size.Height);
        surface.WritePixels(new PixelRect(0, 0, size.Width, size.Height), LayerMask.SolidPixels(size.Width, size.Height, fill));
        var mask = new LayerMask(surface);

        node.Mask = mask;
        history.Push(new MaskCommand("Add mask", tree, node, null, mask));
        tree.NotifyChanged();
        return mask;
    }

    /// <summary>Throws the mask away (the layer shows fully again). Undo brings the mask back with its pixels.</summary>
    public bool RemoveMask(ILayerNode node)
    {
        if (node.Mask is not { } old) return false;

        node.Mask = null;
        history.Push(new MaskCommand("Delete mask", tree, node, old, null));
        tree.NotifyChanged();
        return true;
    }

    /// <summary>
    /// "Apply Layer Mask": multiplies the layer's pixels (color and alpha) by the mask coverage and removes the mask, as ONE undo step
    /// (pixel patch + mask removal). Design ours: it uses the mask even when it is disabled. Only for pixel layers (a group has no
    /// pixels of its own), and not for a locked layer.
    /// </summary>
    public bool ApplyMask(Layer layer)
    {
        if (layer.Mask is not { } mask || layer.Locked || !tree.Contains(layer)) return false;

        var all = new PixelRect(0, 0, layer.Surface.Width, layer.Surface.Height);
        byte[] before = layer.Surface.ReadPixels(all);
        byte[] maskPixels = mask.Surface.ReadPixels(all);   // same surface type as the layer, so the same row order
        byte[] after = [.. before];

        for (int i = 0; i < before.Length; i += 4)
        {
            float coverage = LayerMask.Coverage(new Vector4(maskPixels[i], maskPixels[i + 1], maskPixels[i + 2], maskPixels[i + 3]) / 255f);
            for (int c = 0; c < 4; c++) after[i + c] = (byte)MathF.Round(before[i + c] * coverage);
        }

        layer.Surface.WritePixels(all, after);
        layer.Mask = null;
        history.Push(new CompositeCommand("Apply mask",
        [
            new PixelPatchCommand("Apply mask pixels", layer.Surface, all, before, after),
            new MaskCommand("Apply mask", tree, layer, mask, null),
        ]));
        tree.NotifyChanged();
        return true;
    }

    // ----- helpers -----

    private bool IsUsableParent(LayerGroup group) => ReferenceEquals(group, tree.Root) || tree.Contains(group);

    private void Run(string commandName, IReadOnlyList<ChildrenChange> changes, long retainedBytes = 0)
    {
        var command = new ChildrenSnapshotCommand(commandName, tree, changes, retainedBytes);
        command.Redo();   // apply through the command itself
        history.Push(command);
    }

    private void Set<T>(string commandName, T oldValue, T newValue, Action<T> set)
    {
        if (EqualityComparer<T>.Default.Equals(oldValue, newValue)) return;

        set(newValue);
        history.Push(new TreePropertyCommand<T>(commandName, tree, set, oldValue, newValue));
        tree.NotifyChanged();
    }
}

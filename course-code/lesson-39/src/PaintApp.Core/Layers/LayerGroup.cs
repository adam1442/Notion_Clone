using PaintApp.Core.Compositing;

namespace PaintApp.Core.Layers;

/// <summary>
/// A folder of layers and other groups (lesson 18b). Children are listed bottom to top, like <see cref="LayerStack"/>.
/// <see cref="PassThrough"/> (the default, as in Photoshop) means "the group is only a folder for organizing": its children are
/// composited directly onto what is below the group. With PassThrough off the group is ISOLATED: its children are first
/// combined with each other on a transparent backdrop, and that single picture is then composited with the group's own
/// Opacity, BlendMode and Mask.
/// </summary>
public sealed class LayerGroup(Guid id, string name) : ILayerNode
{
    private readonly List<ILayerNode> _children = [];

    public Guid Id { get; } = id;

    public string Name { get; set; } = name;

    public bool Visible { get; set; } = true;

    public float Opacity
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 1f;

    public BlendMode BlendMode { get; set; } = BlendMode.Normal;

    public LayerMask? Mask { get; set; }

    /// <summary>Default true. See the class summary; the exact formula is in <see cref="TreeCompositor"/>.</summary>
    public bool PassThrough { get; set; } = true;

    public IReadOnlyList<ILayerNode> Children => _children;

    internal void SetChildren(IEnumerable<ILayerNode> nodes)
    {
        ILayerNode[] copy = [.. nodes];   // the argument may be a view of _children itself
        _children.Clear();
        _children.AddRange(copy);
    }

    internal void InsertChild(int index, ILayerNode node) => _children.Insert(index, node);

    internal void RemoveChildAt(int index) => _children.RemoveAt(index);

    public override string ToString() => $"[{Name}] {(PassThrough ? "pass-through" : BlendMode)} ({_children.Count})";
}

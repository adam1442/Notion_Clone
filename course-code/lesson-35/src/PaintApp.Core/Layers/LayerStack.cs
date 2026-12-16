namespace PaintApp.Core.Layers;

/// <summary>
/// The ordered list of layers of a document. Index 0 is the BOTTOM layer (painted first), the last one is on top.
/// One layer is "active": brush strokes go there. This class only changes the structure; it knows nothing about undo.
/// </summary>
public sealed class LayerStack
{
    private readonly List<Layer> _layers = [];

    public event Action? Changed;

    public IReadOnlyList<Layer> Layers => _layers;

    public int Count => _layers.Count;

    public Layer this[int index] => _layers[index];

    public Layer? Active { get; private set; }

    public int ActiveIndex => Active is null ? -1 : _layers.IndexOf(Active);

    public int IndexOf(Layer layer) => _layers.IndexOf(layer);

    public bool Contains(Layer layer) => _layers.Contains(layer);

    /// <summary>Inserts at <paramref name="index"/> (0 = bottom). The first layer ever added becomes active.</summary>
    public void Insert(int index, Layer layer)
    {
        ArgumentNullException.ThrowIfNull(layer);
        if (_layers.Contains(layer)) throw new InvalidOperationException("The layer is already in the stack.");
        if (index < 0 || index > _layers.Count) throw new ArgumentOutOfRangeException(nameof(index));

        _layers.Insert(index, layer);
        Active ??= layer;
        Changed?.Invoke();
    }

    /// <summary>Removes the layer. If it was active, the layer below becomes active (or the one above when it was the bottom).</summary>
    public int Remove(Layer layer)
    {
        int index = _layers.IndexOf(layer);
        if (index < 0) throw new InvalidOperationException("The layer is not in the stack.");

        _layers.RemoveAt(index);
        if (ReferenceEquals(Active, layer))
            Active = _layers.Count == 0 ? null : _layers[Math.Clamp(index - 1, 0, _layers.Count - 1)];

        Changed?.Invoke();
        return index;
    }

    /// <summary>Moves a layer to a new index (index in the list AFTER the layer was taken out).</summary>
    public void Move(Layer layer, int newIndex)
    {
        int old = _layers.IndexOf(layer);
        if (old < 0) throw new InvalidOperationException("The layer is not in the stack.");
        if (newIndex < 0 || newIndex >= _layers.Count) throw new ArgumentOutOfRangeException(nameof(newIndex));
        if (old == newIndex) return;

        _layers.RemoveAt(old);
        _layers.Insert(newIndex, layer);
        Changed?.Invoke();
    }

    public void Activate(Layer? layer)
    {
        if (layer is not null && !_layers.Contains(layer)) throw new InvalidOperationException("The layer is not in the stack.");
        if (ReferenceEquals(Active, layer)) return;

        Active = layer;
        Changed?.Invoke();
    }

    /// <summary>Tells listeners that a property of a layer changed (name, opacity, visibility...).</summary>
    public void NotifyChanged() => Changed?.Invoke();
}

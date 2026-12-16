using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;

namespace PaintApp.Core.Layers;

/// <summary>
/// The only place that changes layers on behalf of the user: it applies the change AND pushes the undo command.
/// UI code calls this class, never <see cref="LayerStack"/> directly, so no edit can skip the history.
/// </summary>
public sealed class LayerEditor(LayerStack stack, UndoStack history, ILayerSurfaceFactory factory, CanvasSize size)
{
    private int _counter;

    public LayerStack Stack => stack;

    /// <summary>Adds an empty transparent layer above the active one (or on top when nothing is active) and activates it.</summary>
    public Layer AddLayer(string? name = null)
    {
        var layer = new Layer(Guid.NewGuid(), name ?? $"Layer {++_counter}", factory.Create(size.Width, size.Height));
        Layer? previous = stack.Active;
        int index = previous is null ? stack.Count : stack.IndexOf(previous) + 1;

        stack.Insert(index, layer);
        stack.Activate(layer);
        history.Push(new AddLayerCommand(stack, layer, index, previous));
        return layer;
    }

    /// <summary>Deletes a layer. A document always keeps at least one layer, so deleting the last one returns false.</summary>
    public bool Delete(Layer layer)
    {
        if (stack.Count <= 1 || !stack.Contains(layer)) return false;

        bool wasActive = ReferenceEquals(stack.Active, layer);
        int index = stack.Remove(layer);
        history.Push(new RemoveLayerCommand(stack, layer, index, wasActive));
        return true;
    }

    /// <summary>Copies name, settings and pixels into a new layer right above the original and activates it.</summary>
    public Layer Duplicate(Layer layer)
    {
        ILayerSurface surface = factory.Create(size.Width, size.Height);
        var all = new PixelRect(0, 0, size.Width, size.Height);
        surface.WritePixels(all, layer.Surface.ReadPixels(all));

        var copy = new Layer(Guid.NewGuid(), layer.Name + " copy", surface) { Visible = layer.Visible, Opacity = layer.Opacity, BlendMode = layer.BlendMode };
        Layer? previous = stack.Active;
        int index = stack.IndexOf(layer) + 1;

        stack.Insert(index, copy);
        stack.Activate(copy);
        history.Push(new AddLayerCommand(stack, copy, index, previous));
        return copy;
    }

    /// <summary>Moves a layer to <paramref name="newIndex"/> (clamped to the valid range). Returns false if nothing moved.</summary>
    public bool MoveTo(Layer layer, int newIndex)
    {
        int from = stack.IndexOf(layer);
        if (from < 0) return false;

        int to = Math.Clamp(newIndex, 0, stack.Count - 1);
        if (to == from) return false;

        stack.Move(layer, to);
        history.Push(new MoveLayerCommand(stack, layer, from, to));
        return true;
    }

    public bool MoveUp(Layer layer) => MoveTo(layer, stack.IndexOf(layer) + 1);

    public bool MoveDown(Layer layer) => MoveTo(layer, stack.IndexOf(layer) - 1);

    public bool SetOpacity(Layer layer, float value)
    {
        value = Math.Clamp(value, 0f, 1f);
        return Change("Layer opacity", layer.Opacity, value, v => layer.Opacity = v);
    }

    public bool SetVisible(Layer layer, bool value) => Change("Layer visibility", layer.Visible, value, v => layer.Visible = v);

    public bool SetBlendMode(Layer layer, BlendMode value) => Change("Layer blend mode", layer.BlendMode, value, v => layer.BlendMode = v);

    public bool SetLocked(Layer layer, bool value) => Change("Layer lock", layer.Locked, value, v => layer.Locked = v);

    public bool Rename(Layer layer, string name) => Change("Rename layer", layer.Name, name, v => layer.Name = v);

    private bool Change<T>(string commandName, T oldValue, T newValue, Action<T> set)
    {
        if (EqualityComparer<T>.Default.Equals(oldValue, newValue)) return false; // no empty history steps

        set(newValue);
        stack.NotifyChanged();
        history.Push(new LayerPropertyCommand<T>(commandName, stack, set, oldValue, newValue));
        return true;
    }
}

using PaintApp.Core.History;

namespace PaintApp.Core.Layers;

// Every command here is created AFTER the change was applied (the UndoStack rule from lesson 3).
// Commands hold the Layer OBJECT, not an index or an id lookup: a deleted layer keeps its pixels inside the command until history drops it.

public sealed class AddLayerCommand(LayerStack stack, Layer layer, int index, Layer? previousActive) : IHistoryCommand
{
    public string Name => "Add layer";
    public long SizeInBytes => 0;

    public void Undo()
    {
        stack.Remove(layer);
        if (previousActive is not null && stack.Contains(previousActive)) stack.Activate(previousActive);
    }

    public void Redo()
    {
        stack.Insert(index, layer);
        stack.Activate(layer);
    }
}

public sealed class RemoveLayerCommand(LayerStack stack, Layer layer, int index, bool wasActive) : IHistoryCommand
{
    public string Name => "Delete layer";

    /// <summary>The removed layer's pixels stay alive inside this command, so it counts their memory.</summary>
    public long SizeInBytes => (long)layer.Surface.Width * layer.Surface.Height * 4;

    public void Undo()
    {
        stack.Insert(index, layer);
        if (wasActive) stack.Activate(layer);
    }

    public void Redo() => stack.Remove(layer);
}

public sealed class MoveLayerCommand(LayerStack stack, Layer layer, int from, int to) : IHistoryCommand
{
    public string Name => "Move layer";
    public long SizeInBytes => 0;

    public void Undo() => stack.Move(layer, from);

    public void Redo() => stack.Move(layer, to);
}

/// <summary>Changes one value (opacity, visibility, name, lock) and remembers the old one.</summary>
public sealed class LayerPropertyCommand<T>(string name, LayerStack stack, Action<T> set, T oldValue, T newValue) : IHistoryCommand
{
    public string Name => name;
    public long SizeInBytes => 0;

    public void Undo()
    {
        set(oldValue);
        stack.NotifyChanged();
    }

    public void Redo()
    {
        set(newValue);
        stack.NotifyChanged();
    }
}

/// <summary>Several commands that undo as one step (merge down = pixel patch + remove layer).</summary>
public sealed class CompositeCommand(string name, IReadOnlyList<IHistoryCommand> parts) : IHistoryCommand
{
    public string Name => name;

    public long SizeInBytes => parts.Sum(p => p.SizeInBytes);

    public void Undo()
    {
        for (int i = parts.Count - 1; i >= 0; i--) parts[i].Undo();
    }

    public void Redo()
    {
        foreach (IHistoryCommand part in parts) part.Redo();
    }
}

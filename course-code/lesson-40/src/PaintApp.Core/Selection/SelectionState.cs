using PaintApp.Core.History;

namespace PaintApp.Core.Selection;

/// <summary>
/// The document's current selection plus its undoable edits. Current == null means "no selection" (everything editable);
/// an EMPTY mask means "a selection that contains no pixel" (nothing editable).
/// </summary>
public sealed class SelectionState(int width, int height, UndoStack history)
{
    public int Width { get; private set; } = width;

    public int Height { get; private set; } = height;

    public SelectionMask? Current { get; private set; }

    public event Action? Changed;

    /// <summary>
    /// Lesson 37: the canvas changed size. A mask of the old size cannot be kept, so the selection is dropped WITHOUT an undo step: older steps
    /// are undone only after the canvas resize itself was undone, i.e. when the size matches them again (history is a line).
    /// </summary>
    public void Resize(int newWidth, int newHeight)
    {
        if (newWidth <= 0 || newHeight <= 0) throw new ArgumentOutOfRangeException(nameof(newWidth));
        Width = newWidth;
        Height = newHeight;
        Current = null;
        Changed?.Invoke();
    }

    /// <summary>Combines a new shape with the current selection. With no selection: Subtract means "everything except the shape"; the other ops give the shape.</summary>
    public void Apply(SelectionMask shape, SelectionOp op, string name = "Selection")
    {
        if (shape.Width != Width || shape.Height != Height) throw new ArgumentException("The shape must have the canvas size.", nameof(shape));

        SelectionMask next = Current switch
        {
            null when op == SelectionOp.Subtract => SelectionMask.All(Width, Height).Combine(shape, op),
            null => shape,
            SelectionMask current => current.Combine(shape, op),
        };
        Set(next, name);
    }

    public void SelectAll() => Set(SelectionMask.All(Width, Height), "Select All");

    public void Deselect() => Set(null, "Deselect");

    /// <summary>Inverts the selection. With no selection nothing changes (an inverted "everything" would be empty, which is not what users expect).</summary>
    public void Invert()
    {
        if (Current is not null) Set(Current.Invert(), "Invert Selection");
    }

    public void Feather(float radius)
    {
        if (Current is not null && radius > 0f) Set(Current.Feather(radius), "Feather Selection");
    }

    private void Set(SelectionMask? next, string name)
    {
        SelectionMask? previous = Current;
        if (ReferenceEquals(previous, next)) return;
        Current = next;
        history.Push(new SelectionCommand(name, this, previous, next));
        Changed?.Invoke();
    }

    internal void Restore(SelectionMask? mask)
    {
        Current = mask;
        Changed?.Invoke();
    }
}

/// <summary>Undo = put the previous reference back (masks are immutable).</summary>
public sealed class SelectionCommand(string name, SelectionState state, SelectionMask? before, SelectionMask? after) : IHistoryCommand
{
    public string Name => name;

    public long SizeInBytes => (before?.SizeInBytes ?? 0) + (after?.SizeInBytes ?? 0);

    public void Undo() => state.Restore(before);

    public void Redo() => state.Restore(after);
}

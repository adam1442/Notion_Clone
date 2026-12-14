namespace PaintApp.Core.History;

public sealed class UndoStack(int maxSteps = 100, long maxBytes = 512L * 1024 * 1024)
{
    private readonly List<IHistoryCommand> _undo = [];   // oldest first
    private readonly Stack<IHistoryCommand> _redo = new();

    public event Action? Changed;

    public bool CanUndo => _undo.Count > 0;
    public bool CanRedo => _redo.Count > 0;
    public int UndoCount => _undo.Count;
    public int RedoCount => _redo.Count;

    public long TotalBytes
    {
        get
        {
            long total = 0;
            foreach (var c in _undo) total += c.SizeInBytes;
            foreach (var c in _redo) total += c.SizeInBytes;
            return total;
        }
    }

    /// <summary>Records a command that has already been applied. Clears the redo branch.</summary>
    public void Push(IHistoryCommand command)
    {
        _redo.Clear();
        _undo.Add(command);

        // Drop the oldest steps, but never the newest one.
        while (_undo.Count > 1 && (_undo.Count > maxSteps || TotalBytes > maxBytes))
            _undo.RemoveAt(0);

        Changed?.Invoke();
    }

    public bool Undo()
    {
        if (!CanUndo) return false;

        IHistoryCommand command = _undo[^1];
        command.Undo();                       // may throw: state is unchanged if it does
        _undo.RemoveAt(_undo.Count - 1);
        _redo.Push(command);

        Changed?.Invoke();
        return true;
    }

    public bool Redo()
    {
        if (!CanRedo) return false;

        IHistoryCommand command = _redo.Peek();
        command.Redo();
        _redo.Pop();
        _undo.Add(command);

        Changed?.Invoke();
        return true;
    }
}

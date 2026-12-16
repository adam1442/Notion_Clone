using PaintApp.Core.Geometry;

namespace PaintApp.Core.History;

/// <summary>Handle of an open group (see <see cref="UndoStack.BeginGroup"/>). Use it in a <c>using</c>: leaving the block without <see cref="Commit"/> rolls back.</summary>
public sealed class UndoGroup : IDisposable
{
    private readonly UndoStack _stack;
    private bool _closed;

    internal UndoGroup(UndoStack stack, string name)
    {
        _stack = stack;
        Name = name;
    }

    public string Name { get; }

    /// <summary>Commands pushed so far (already applied).</summary>
    internal List<IHistoryCommand> Pending { get; } = [];

    public int Count => Pending.Count;

    public void Commit()
    {
        if (_closed) throw new InvalidOperationException("The group is already closed.");
        _closed = true;
        _stack.EndGroup(this, commit: true);
    }

    public void Dispose()
    {
        if (_closed) return;
        _closed = true;
        _stack.EndGroup(this, commit: false);
    }
}

/// <summary>Several commands as one undo step. Undo goes backwards, redo forwards.</summary>
public sealed class GroupCommand(string name, IReadOnlyList<IHistoryCommand> commands) : IHistoryCommand
{
    public string Name => name;

    public long SizeInBytes => commands.Sum(c => c.SizeInBytes);

    /// <summary>The union of the parts, or null (refresh everything) as soon as one part cannot say.</summary>
    public PixelRect? DirtyRect
    {
        get
        {
            PixelRect? total = null;
            foreach (IHistoryCommand command in commands)
            {
                if (command.DirtyRect is not { } rect) return null;
                total = total is { } t ? t.Union(rect) : rect;
            }

            return total;
        }
    }

    public int Count => commands.Count;

    public void Undo()
    {
        for (int i = commands.Count - 1; i >= 0; i--) commands[i].Undo();
    }

    public void Redo()
    {
        foreach (IHistoryCommand command in commands) command.Redo();
    }
}

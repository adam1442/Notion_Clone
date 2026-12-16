using PaintApp.Core.History;

namespace PaintApp.Core.Documents;

/// <summary>The state of the document at one moment, taken BEFORE the slow part of a save starts.</summary>
public readonly record struct SavePoint(IHistoryCommand? Top, int ForcedCount);

/// <summary>
/// "Are there unsaved changes?" answered without a flag that every command must remember to set. The document is clean when the command on top of the
/// undo stack is the same object as when we last saved; so undo back to the saved state is clean again, and redo away from it is dirty again.
/// <see cref="MarkDirty"/> is for the few changes that bypass undo (our design: there should be none, but opening an old format may need it).
/// </summary>
public sealed class DirtyTracker
{
    private readonly UndoStack _history;
    private IHistoryCommand? _cleanTop;
    private int _cleanForced;
    private int _forced;

    public DirtyTracker(UndoStack history)
    {
        _history = history;
        _cleanTop = history.Top;
        history.Changed += () => Changed?.Invoke();
    }

    public event Action? Changed;

    public bool IsDirty => !ReferenceEquals(_history.Top, _cleanTop) || _forced != _cleanForced;

    public SavePoint Capture() => new(_history.Top, _forced);

    /// <summary>Call after a successful save with the point captured BEFORE it: edits made while the file was being written keep the document dirty.</summary>
    public void MarkClean(SavePoint point)
    {
        _cleanTop = point.Top;
        _cleanForced = point.ForcedCount;
        Changed?.Invoke();
    }

    public void MarkDirty()
    {
        _forced++;
        Changed?.Invoke();
    }
}

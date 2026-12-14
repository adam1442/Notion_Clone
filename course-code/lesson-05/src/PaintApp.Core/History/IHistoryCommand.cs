namespace PaintApp.Core.History;

/// <summary>One undoable step. It has ALREADY been applied when it is pushed on the stack.</summary>
public interface IHistoryCommand
{
    string Name { get; }

    /// <summary>Approximate memory held by this command; used to limit history size.</summary>
    long SizeInBytes { get; }

    void Undo();
    void Redo();
}

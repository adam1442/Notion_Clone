using PaintApp.Core.Geometry;

namespace PaintApp.Core.History;

/// <summary>One undoable step. It has ALREADY been applied when it is pushed on the stack.</summary>
public interface IHistoryCommand
{
    string Name { get; }

    /// <summary>Approximate memory held by this command; used to limit history size.</summary>
    long SizeInBytes { get; }

    /// <summary>
    /// The only canvas rectangle whose pixels this command can change, or null when unknown / not a pixel change (layer added, hidden, reordered …).
    /// The screen refreshes just this rectangle after Undo / Redo; null means "refresh everything". A default member, so old commands keep working.
    /// </summary>
    PixelRect? DirtyRect => null;

    void Undo();
    void Redo();
}

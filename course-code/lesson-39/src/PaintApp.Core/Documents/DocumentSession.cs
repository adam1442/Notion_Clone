using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Documents;

/// <summary>
/// One open document with its history, file name and dirty state. The UI talks only to this class for New / Open / Save:
/// <list type="number">
/// <item>capture (on the caller's thread, which owns the surfaces) → </item>
/// <item>write (thread pool; the user can keep painting) → </item>
/// <item>mark clean with the point taken in step 1 (back on the caller's context).</item>
/// </list>
/// </summary>
public sealed class DocumentSession
{
    private int _saving;

    public DocumentSession(PaintDocument document, UndoStack history, string? filePath = null)
    {
        Document = document;
        History = history;
        FilePath = filePath;
        Dirty = new DirtyTracker(history);
    }

    public PaintDocument Document { get; }

    public UndoStack History { get; }

    public DirtyTracker Dirty { get; }

    /// <summary>The file this document is saved to, or null for a new document.</summary>
    public string? FilePath { get; private set; }

    public bool IsSaving => Volatile.Read(ref _saving) == 1;

    public string DisplayName => FilePath is null ? "Untitled" : Path.GetFileNameWithoutExtension(FilePath);

    public static (DocumentSession Session, IReadOnlyList<string> Warnings) Open(
        string path, ILayerSurfaceFactory factory, LoadOptions? options = null, IProgress<double>? progress = null, CancellationToken cancel = default)
    {
        DocumentLoadResult loaded = DocumentFile.Open(path, factory, options, progress, cancel);
        return (new DocumentSession(loaded.Document, new UndoStack(), path), loaded.Warnings);
    }

    public static DocumentSession New(CanvasSize size, ILayerSurfaceFactory factory, string layerName = "Background")
    {
        var tree = new LayerTree();
        var history = new UndoStack();
        var session = new DocumentSession(new PaintDocument(size, tree), history);
        var editor = new LayerTreeEditor(tree, history, factory, size);
        Layer first = editor.AddLayer(name: layerName);
        history.Clear();   // creating the first layer is not an "undo step" of a new document
        session.Document.ActiveNodeId = first.Id;
        session.Dirty.MarkClean(session.Dirty.Capture());
        return session;
    }

    public async Task SaveAsync(
        string path,
        SurfaceRowOrder surfaceOrder,
        SaveOptions? options = null,
        IProgress<double>? progress = null,
        CancellationToken cancel = default,
        PixelStorage storage = PixelStorage.Sparse)
    {
        if (Interlocked.CompareExchange(ref _saving, 1, 0) != 0) throw new InvalidOperationException("A save is already running.");
        try
        {
            SavePoint point = Dirty.Capture();
            DocumentSnapshot snapshot = DocumentSnapshot.Capture(Document, surfaceOrder, storage);

            await Task.Run(() => DocumentFile.Save(path, snapshot, options, progress, cancel), cancel).ConfigureAwait(true);

            FilePath = path;
            Dirty.MarkClean(point);
        }
        finally
        {
            Volatile.Write(ref _saving, 0);
        }
    }
}

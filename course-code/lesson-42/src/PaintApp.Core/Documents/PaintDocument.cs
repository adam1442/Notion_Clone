using PaintApp.Core.Artboards;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using PaintApp.Core.Presets;

namespace PaintApp.Core.Documents;

/// <summary>
/// What a file contains: canvas size, the layer TREE (lesson 18b), which node is active, and the brush in use.
/// Not in the file on purpose: undo history (it would hold GBs and its commands point to live objects), the view (zoom/pan) and the stroke order
/// (pixels are the truth; replaying strokes would need every future parameter to stay deterministic forever).
/// </summary>
public sealed class PaintDocument
{
    public PaintDocument(CanvasSize size, LayerTree tree)
    {
        if (!size.IsValid) throw new ArgumentOutOfRangeException(nameof(size), "The canvas size must be positive.");
        ArgumentNullException.ThrowIfNull(tree);
        Size = size;
        Tree = tree;
        Artboards = new ArtboardSet(tree);
    }

    /// <summary>
    /// The canvas size. Lesson 37: it is no longer fixed for life; only <see cref="PaintApp.Core.Canvas.CanvasResizer"/> (through its undoable
    /// command) changes it, and everything that caches the size listens to <see cref="SizeChanged"/>.
    /// </summary>
    public CanvasSize Size { get; private set; }

    /// <summary>Raised AFTER the size and all surfaces of the document were replaced, for do, undo and redo alike.</summary>
    public event Action<CanvasSize>? SizeChanged;

    internal void ApplyCanvasSize(CanvasSize size)
    {
        Size = size;
        SizeChanged?.Invoke(size);
    }

    public LayerTree Tree { get; }

    /// <summary>Artboards (lesson 22). Empty for a document that never used them; then every composite is exactly the lesson 18b result.</summary>
    public ArtboardSet Artboards { get; }

    /// <summary>The layer or group that receives strokes; null if none.</summary>
    public Guid? ActiveNodeId { get; set; }

    /// <summary>The brush in use, saved with the same codec as presets (so a new brush parameter is saved with no change here).</summary>
    public BrushPreset? ActiveBrush { get; set; }
}

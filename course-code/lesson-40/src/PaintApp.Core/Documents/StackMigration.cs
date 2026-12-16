using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Documents;

/// <summary>
/// Bridge for the flat <see cref="LayerStack"/> of lessons 17 and 17b: it becomes the children of the root of a <see cref="LayerTree"/> (same order, same
/// <see cref="Layer"/> objects). The app can keep using the stack until the UI moves to the tree (a debt noted in HANDOFF); files are always written from a tree.
/// </summary>
public static class StackMigration
{
    public static PaintDocument ToDocument(CanvasSize size, LayerStack stack)
    {
        var tree = new LayerTree();
        for (int i = 0; i < stack.Count; i++) tree.Insert(tree.Root, i, stack[i]);
        return new PaintDocument(size, tree) { ActiveNodeId = stack.Active?.Id };
    }
}

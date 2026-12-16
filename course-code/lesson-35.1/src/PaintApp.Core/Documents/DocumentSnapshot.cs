using PaintApp.Core.Artboards;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using PaintApp.Core.Presets;

namespace PaintApp.Core.Documents;

public enum NodeKind
{
    Layer,
    Group,
}

public sealed record MaskSnapshot(bool Enabled, byte[] Pixels);

/// <summary>A frozen copy of one node. Pixels are premultiplied RGBA8, top-first (file order).</summary>
public sealed record NodeSnapshot(
    NodeKind Kind,
    Guid Id,
    string Name,
    bool Visible,
    float Opacity,
    BlendMode BlendMode,
    bool Locked,
    bool PassThrough,
    byte[]? Pixels,
    MaskSnapshot? Mask,
    IReadOnlyList<NodeSnapshot> Children);

/// <summary>
/// An immutable copy of everything a file needs. Saving has two phases: <see cref="Capture"/> (fast; must run on the thread that owns the surfaces —
/// for the GPU that is the GL thread) and <c>DocumentWriter.Write</c> (slow: hashing and compression; may run on any thread). Because the snapshot owns copies,
/// the user can keep painting while the file is written.
/// </summary>
public sealed class DocumentSnapshot
{
    private DocumentSnapshot(CanvasSize size, IReadOnlyList<NodeSnapshot> nodes, Guid? activeNodeId, string? brushJson, IReadOnlyList<ArtboardSnapshot> artboards)
    {
        Artboards = artboards;
        Size = size;
        Nodes = nodes;
        ActiveNodeId = activeNodeId;
        BrushJson = brushJson;
    }

    public CanvasSize Size { get; }

    /// <summary>Children of the root, bottom to top.</summary>
    public IReadOnlyList<NodeSnapshot> Nodes { get; }

    public Guid? ActiveNodeId { get; }

    /// <summary>The brush as preset JSON text, or null.</summary>
    public string? BrushJson { get; }

    /// <summary>Active artboards, bottom to top (lesson 22).</summary>
    public IReadOnlyList<ArtboardSnapshot> Artboards { get; }

    public static DocumentSnapshot Capture(PaintDocument document, SurfaceRowOrder order)
    {
        ArgumentNullException.ThrowIfNull(document);
        int count = 0;
        IReadOnlyList<NodeSnapshot> nodes = CaptureChildren(document, document.Tree.Root, order, 1, ref count);

        string? brush = document.ActiveBrush is { } preset ? PresetJson.Write(preset) : null;
        Guid? active = document.ActiveNodeId is { } id && document.Tree.Nodes().Any(n => n.Id == id) ? id : null;
        ArtboardSnapshot[] boards = [.. document.Artboards.Active.Select(b => new ArtboardSnapshot(b.Id, b.Bounds, b.Background, b.Locked))];
        return new DocumentSnapshot(document.Size, nodes, active, brush, boards);
    }

    private static List<NodeSnapshot> CaptureChildren(PaintDocument doc, LayerGroup group, SurfaceRowOrder order, int depth, ref int count)
    {
        if (depth > DocumentFormat.MaxDepth) throw new InvalidOperationException($"The layer tree is deeper than {DocumentFormat.MaxDepth} levels.");

        var result = new List<NodeSnapshot>(group.Children.Count);
        foreach (ILayerNode node in group.Children)
        {
            if (++count > DocumentFormat.MaxNodes) throw new InvalidOperationException($"The document has more than {DocumentFormat.MaxNodes} layers and groups.");

            MaskSnapshot? mask = node.Mask is { } m ? new MaskSnapshot(m.Enabled, Read(m.Surface, doc.Size, order)) : null;
            switch (node)
            {
                case Layer layer:
                    result.Add(new NodeSnapshot(NodeKind.Layer, layer.Id, layer.Name, layer.Visible, layer.Opacity, layer.BlendMode,
                        layer.Locked, false, Read(layer.Surface, doc.Size, order), mask, []));
                    break;
                case LayerGroup inner:
                    result.Add(new NodeSnapshot(NodeKind.Group, inner.Id, inner.Name, inner.Visible, inner.Opacity, inner.BlendMode,
                        false, inner.PassThrough, null, mask, CaptureChildren(doc, inner, order, depth + 1, ref count)));
                    break;
                default:
                    throw new NotSupportedException($"Unknown node type {node.GetType().Name}.");
            }
        }

        return result;
    }

    private static byte[] Read(ILayerSurface surface, CanvasSize size, SurfaceRowOrder order)
    {
        if (surface.Width != size.Width || surface.Height != size.Height)
            throw new InvalidOperationException("A surface does not have the document size.");
        byte[] raw = surface.ReadPixels(new PixelRect(0, 0, size.Width, size.Height));
        return PixelRows.Convert(raw, size.Width, size.Height, order);
    }
}

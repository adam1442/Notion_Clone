using PaintApp.Core.Compositing;

namespace PaintApp.Core.Layers;

/// <summary>
/// What a layer and a group have in common (lesson 18b): identity, name, visibility, opacity, blend mode and an optional mask.
/// The compositor and the editor talk to this interface, so they do not care whether a node is a pixel layer or a folder.
/// </summary>
public interface ILayerNode
{
    Guid Id { get; }

    string Name { get; set; }

    bool Visible { get; set; }

    /// <summary>0..1.</summary>
    float Opacity { get; set; }

    /// <summary>For a <see cref="Layer"/>: its blend mode. For a <see cref="LayerGroup"/>: used only when the group is NOT Pass Through.</summary>
    BlendMode BlendMode { get; set; }

    LayerMask? Mask { get; set; }
}

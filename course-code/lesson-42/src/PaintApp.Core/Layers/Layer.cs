using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;

namespace PaintApp.Core.Layers;

/// <summary>
/// The pixels of one layer. It extends <see cref="IPixelSurface"/> on purpose: <c>PixelPatchCommand</c> (lesson 3) already
/// knows how to undo a stroke on "something that can be overwritten", so layers need no new patch command.
/// </summary>
public interface ILayerSurface : IPixelSurface
{
    int Width { get; }
    int Height { get; }

    /// <summary>Premultiplied RGBA8 of <paramref name="rect"/>, in the SAME row order <see cref="IPixelSurface.WritePixels"/> expects.</summary>
    byte[] ReadPixels(PixelRect rect);
}

/// <summary>Creates surfaces of the document size. The CPU reference and the GPU implementation each have one.</summary>
public interface ILayerSurfaceFactory
{
    ILayerSurface Create(int width, int height);
}

/// <summary>
/// Metadata of one layer. Pixels live in <see cref="Surface"/>. A layer is an object with identity: history commands keep a
/// reference to it, so a deleted layer can come back with its pixels and its place in the stack (undo).
/// </summary>
public sealed class Layer(Guid id, string name, ILayerSurface surface) : ILayerNode
{
    public Guid Id { get; } = id;

    public string Name { get; set; } = name;

    public ILayerSurface Surface { get; internal set; } = surface;   // lesson 37: replaced (and put back by undo) when the canvas size changes

    public bool Visible { get; set; } = true;

    /// <summary>0..1; multiplies the layer's premultiplied color and alpha when layers are combined.</summary>
    public float Opacity
    {
        get;
        set => field = Math.Clamp(value, 0f, 1f);
    } = 1f;

    /// <summary>How this layer is combined with everything below it (default Normal). Opacity is applied first, then the mode (W3C: opacity scales the source alpha).</summary>
    public BlendMode BlendMode { get; set; } = BlendMode.Normal;

    /// <summary>Optional mask (lesson 18b): where it is black the layer is hidden, where it is white the layer shows.</summary>
    public LayerMask? Mask { get; set; }

    /// <summary>A locked layer refuses painting (design ours: it still shows, moves and changes opacity).</summary>
    public bool Locked { get; set; }

    public override string ToString() => $"{Name} ({Opacity:P0}{(Visible ? "" : ", hidden")}{(Locked ? ", locked" : "")})";
}

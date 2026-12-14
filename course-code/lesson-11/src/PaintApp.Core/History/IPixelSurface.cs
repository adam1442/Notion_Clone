using PaintApp.Core.Geometry;

namespace PaintApp.Core.History;

/// <summary>Anything whose pixels can be overwritten: the real GPU canvas, or a fake in tests.</summary>
public interface IPixelSurface
{
    /// <param name="rgba">Premultiplied RGBA8, rows in the order glReadPixels returned them.</param>
    void WritePixels(PixelRect rect, byte[] rgba);
}

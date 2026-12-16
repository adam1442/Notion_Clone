using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Layers;

/// <summary>
/// Lesson 35: a layer surface whose pixels live in ordinary memory and can be read and written one pixel or one rectangle at a time.
/// Until lesson 34 the CPU engine (compositor, stroke runner, painter, merge, vector renderer) asked for the concrete class
/// <see cref="CpuLayerSurface"/>; now it asks for this contract, so a dense array (<see cref="CpuLayerSurface"/>) and a lazy tile map
/// (<see cref="TiledSurface"/>) are interchangeable. Row 0 is the TOP row. Pixels are premultiplied RGBA8.
/// </summary>
public interface ICpuPixels : ILayerSurface
{
    /// <summary>Premultiplied color and alpha of one pixel, each 0..1.</summary>
    Vector4 Pixel(int x, int y);

    void SetPixel(int x, int y, Vector4 premultiplied);

    /// <summary>Fills a rectangle (clipped to the surface) with a straight, non-premultiplied color; it is premultiplied here.</summary>
    void Fill(PixelRect rect, Vector4 straight);

    /// <summary>Same as <see cref="IPixelSurface.WritePixels"/> but from a slice of a reused buffer. The length must be exactly <c>width × height × 4</c>.</summary>
    void WritePixels(PixelRect rect, ReadOnlySpan<byte> rgba);
}

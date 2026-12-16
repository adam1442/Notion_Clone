using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Layers;

/// <summary>
/// Reference layer pixels in memory: premultiplied RGBA8, row 0 = TOP. Used by tests, the figure tool and exports.
/// (The GPU surface returns rows bottom-first because of glReadPixels; each surface is only ever read and written by itself,
/// so the two orders never mix.)
/// </summary>
public sealed class CpuLayerSurface : ICpuPixels
{
    private readonly byte[] _data;

    public CpuLayerSurface(int width, int height)
    {
        if (width <= 0 || height <= 0) throw new ArgumentOutOfRangeException(nameof(width), "The size must be positive.");
        Width = width;
        Height = height;
        _data = new byte[checked(width * height * 4)];
    }

    public int Width { get; }

    public int Height { get; }

    private PixelRect Bounds => new(0, 0, Width, Height);

    /// <summary>Premultiplied color and alpha of one pixel, each 0..1.</summary>
    public Vector4 Pixel(int x, int y)
    {
        int i = (y * Width + x) * 4;
        return new Vector4(_data[i], _data[i + 1], _data[i + 2], _data[i + 3]) / 255f;
    }

    public void SetPixel(int x, int y, Vector4 premultiplied)
    {
        int i = (y * Width + x) * 4;
        _data[i] = ToByte(premultiplied.X);
        _data[i + 1] = ToByte(premultiplied.Y);
        _data[i + 2] = ToByte(premultiplied.Z);
        _data[i + 3] = ToByte(premultiplied.W);
    }

    public static byte ToByte(float v) => (byte)MathF.Round(Math.Clamp(v, 0f, 1f) * 255f);

    /// <summary>Fills a rectangle with a straight (non-premultiplied) color; it is premultiplied here.</summary>
    public void Fill(PixelRect rect, Vector4 straight)
    {
        rect = rect.Intersect(Bounds);
        var premultiplied = new Vector4(straight.X * straight.W, straight.Y * straight.W, straight.Z * straight.W, straight.W);
        for (int y = rect.Y; y < rect.Bottom; y++)
        {
            for (int x = rect.X; x < rect.Right; x++) SetPixel(x, y, premultiplied);
        }
    }

    public byte[] ReadPixels(PixelRect rect)
    {
        rect = Check(rect);
        var result = new byte[rect.Width * rect.Height * 4];
        for (int row = 0; row < rect.Height; row++)
            Buffer.BlockCopy(_data, ((rect.Y + row) * Width + rect.X) * 4, result, row * rect.Width * 4, rect.Width * 4);
        return result;
    }

    public void WritePixels(PixelRect rect, byte[] rgba) => WritePixels(rect, rgba.AsSpan());

    /// <summary>Lesson 32d: the same write from a slice of a reused buffer. The length must still be exactly <c>width × height × 4</c>.</summary>
    public void WritePixels(PixelRect rect, ReadOnlySpan<byte> rgba)
    {
        rect = Check(rect);
        if (rgba.Length != rect.Width * rect.Height * 4) throw new ArgumentException("The array does not match the rectangle.", nameof(rgba));
        for (int row = 0; row < rect.Height; row++)
            rgba.Slice(row * rect.Width * 4, rect.Width * 4).CopyTo(_data.AsSpan(((rect.Y + row) * Width + rect.X) * 4, rect.Width * 4));
    }

    private PixelRect Check(PixelRect rect)
    {
        if (rect.IsEmpty || rect.X < 0 || rect.Y < 0 || rect.Right > Width || rect.Bottom > Height)
            throw new ArgumentOutOfRangeException(nameof(rect), "The rectangle must be non-empty and inside the surface.");
        return rect;
    }
}

public sealed class CpuLayerSurfaceFactory : ILayerSurfaceFactory
{
    public ILayerSurface Create(int width, int height) => new CpuLayerSurface(width, height);
}

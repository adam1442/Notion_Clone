using System.Numerics;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Infinite;

/// <summary>
/// Lesson 36: a finite, rectangular VIEW of an <see cref="InfiniteSurface"/>. Local pixel (x, y) is world pixel (x + World.X, y + World.Y).
/// It satisfies <see cref="ICpuPixels"/>, so the brush engine, the undo command and the stroke runner work on it unchanged: they only ever
/// see "a surface of Width × Height". The view does not copy anything. An undo command that holds a window keeps the window's world
/// offset forever, so undo does not depend on where the camera is later (this is the point of choosing a view, not a moving origin).
/// </summary>
public sealed class WindowSurface : ICpuPixels
{
    public const int MaxSide = 16384;

    public const long MaxPixels = 1L << 26;

    internal WindowSurface(InfiniteSurface source, PixelRect world)
    {
        if (world.Width <= 0 || world.Height <= 0) throw new ArgumentOutOfRangeException(nameof(world), "The window must not be empty.");
        if (world.Width > MaxSide || world.Height > MaxSide || (long)world.Width * world.Height > MaxPixels)
            throw new ArgumentOutOfRangeException(nameof(world), $"The window may be at most {MaxSide} pixels on a side and {MaxPixels} pixels in total.");
        if (world.Intersect(InfiniteSurface.Limits) != world) throw new ArgumentOutOfRangeException(nameof(world), "The window must lie inside the limits.");
        Source = source;
        World = world;
    }

    public InfiniteSurface Source { get; }

    /// <summary>The world rectangle this view shows.</summary>
    public PixelRect World { get; }

    public int Width => World.Width;

    public int Height => World.Height;

    private PixelRect Bounds => new(0, 0, Width, Height);

    public PixelRect ToWorld(PixelRect local) => new(local.X + World.X, local.Y + World.Y, local.Width, local.Height);

    public PixelRect ToLocal(PixelRect world) => new(world.X - World.X, world.Y - World.Y, world.Width, world.Height);

    public Vector4 Pixel(int x, int y)
    {
        CheckPoint(x, y);
        return Source.Pixel(x + World.X, y + World.Y);
    }

    public void SetPixel(int x, int y, Vector4 premultiplied)
    {
        CheckPoint(x, y);
        Source.SetPixel(x + World.X, y + World.Y, premultiplied);
    }

    public void Fill(PixelRect rect, Vector4 straight)
    {
        rect = rect.Intersect(Bounds);
        if (!rect.IsEmpty) Source.Fill(ToWorld(rect), straight);
    }

    public byte[] ReadPixels(PixelRect rect)
    {
        Check(rect);
        return Source.ReadPixels(ToWorld(rect));
    }

    public void WritePixels(PixelRect rect, byte[] rgba)
    {
        Check(rect);
        Source.WritePixels(ToWorld(rect), rgba);
    }

    public void WritePixels(PixelRect rect, ReadOnlySpan<byte> rgba)
    {
        Check(rect);
        Source.WritePixels(ToWorld(rect), rgba);
    }

    private void CheckPoint(int x, int y)
    {
        if ((uint)x >= (uint)Width || (uint)y >= (uint)Height) throw new ArgumentOutOfRangeException(nameof(x), $"The pixel ({x}, {y}) is outside the window {Width}×{Height}.");
    }

    private void Check(PixelRect rect)
    {
        if (rect.IsEmpty) return;
        if (rect.X < 0 || rect.Y < 0 || rect.Right > Width || rect.Bottom > Height)
            throw new ArgumentOutOfRangeException(nameof(rect), $"The rectangle {rect} is outside the window {Width}×{Height}.");
    }
}

using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Layers;

/// <summary>
/// Lesson 35: layer pixels stored in square tiles that exist only where something was ever painted.
/// A tile that is not allocated is fully transparent (all bytes 0). Same contract as <see cref="CpuLayerSurface"/>:
/// premultiplied RGBA8, row 0 = TOP, <c>ReadPixels</c>/<c>WritePixels</c> in that order.
///
/// Our design (not Photoshop's): the tile edge is a power of two, so "which tile holds x" is a shift and "where inside the tile" is a mask.
/// The default edge is 128: 128 × 128 × 4 = 65 536 bytes, which stays under the 85 000-byte Large Object Heap threshold (see lesson 32d).
/// A write that would leave a tile all zero releases that tile, so undoing the first stroke on an empty layer returns to zero tiles.
/// Threading: no internal lock. The caller (lesson 34's worker lock) must not read while a write allocates or releases tiles.
/// </summary>
public sealed class TiledSurface : ICpuPixels
{
    public const int DefaultTileSize = 128;

    /// <summary>The tile index array costs 8 bytes per slot; 4 Mi slots = 32 MB. This also bounds the largest canvas: 128 px tiles ⇒ 262 144² px.</summary>
    public const int MaxTiles = 1 << 22;

    private readonly byte[]?[] _tiles;
    private readonly int _shift;
    private readonly int _mask;
    private readonly int _columns;
    private readonly int _tileBytes;

    public TiledSurface(int width, int height, int tileSize = DefaultTileSize)
    {
        if (width <= 0 || height <= 0) throw new ArgumentOutOfRangeException(nameof(width), "The size must be positive.");
        if (tileSize < 16 || tileSize > 1024 || !BitOperations.IsPow2(tileSize))
            throw new ArgumentOutOfRangeException(nameof(tileSize), "The tile size must be a power of two between 16 and 1024.");

        long columns = ((long)width + tileSize - 1) / tileSize;
        long rows = ((long)height + tileSize - 1) / tileSize;
        if (columns * rows > MaxTiles) throw new ArgumentOutOfRangeException(nameof(width), "The surface needs too many tiles.");

        Width = width;
        Height = height;
        TileSize = tileSize;
        _shift = BitOperations.Log2((uint)tileSize);
        _mask = tileSize - 1;
        _columns = (int)columns;
        TileRows = (int)rows;
        _tileBytes = tileSize * tileSize * 4;
        _tiles = new byte[]?[(int)(columns * rows)];
    }

    public int Width { get; }

    public int Height { get; }

    public int TileSize { get; }

    public int TileColumns => _columns;

    public int TileRows { get; }

    /// <summary>How many tiles currently own memory.</summary>
    public int AllocatedTiles { get; private set; }

    /// <summary>Bytes owned by tiles (the tile index array is not counted).</summary>
    public long ResidentBytes => (long)AllocatedTiles * _tileBytes;

    private PixelRect Bounds => new(0, 0, Width, Height);

    public bool IsTileAllocated(int tx, int ty) =>
        (uint)tx < (uint)_columns && (uint)ty < (uint)TileRows && _tiles[ty * _columns + tx] is not null;

    /// <summary>The pixel rectangle of every allocated tile, clipped to the surface, row by row. This is the "non-empty tiles" list a sparse save or export can use.</summary>
    public IEnumerable<PixelRect> AllocatedTileRects()
    {
        for (int ty = 0; ty < TileRows; ty++)
        for (int tx = 0; tx < _columns; tx++)
        {
            if (_tiles[ty * _columns + tx] is not null) yield return TileRect(tx, ty);
        }
    }

    public Vector4 Pixel(int x, int y)
    {
        CheckPoint(x, y);
        byte[]? tile = _tiles[(y >> _shift) * _columns + (x >> _shift)];
        if (tile is null) return Vector4.Zero;
        int i = (((y & _mask) << _shift) + (x & _mask)) * 4;
        return new Vector4(tile[i], tile[i + 1], tile[i + 2], tile[i + 3]) / 255f;
    }

    public void SetPixel(int x, int y, Vector4 premultiplied)
    {
        CheckPoint(x, y);
        byte r = CpuLayerSurface.ToByte(premultiplied.X);
        byte g = CpuLayerSurface.ToByte(premultiplied.Y);
        byte b = CpuLayerSurface.ToByte(premultiplied.Z);
        byte a = CpuLayerSurface.ToByte(premultiplied.W);
        int index = (y >> _shift) * _columns + (x >> _shift);
        byte[]? tile = _tiles[index];
        if (tile is null)
        {
            if ((r | g | b | a) == 0) return;                // writing "nothing" onto "nothing"
            tile = Allocate(index);
        }

        int i = (((y & _mask) << _shift) + (x & _mask)) * 4;
        tile[i] = r;
        tile[i + 1] = g;
        tile[i + 2] = b;
        tile[i + 3] = a;
    }

    public void Fill(PixelRect rect, Vector4 straight)
    {
        rect = rect.Intersect(Bounds);
        if (rect.IsEmpty) return;

        var premultiplied = new Vector4(straight.X * straight.W, straight.Y * straight.W, straight.Z * straight.W, straight.W);
        byte r = CpuLayerSurface.ToByte(premultiplied.X);
        byte g = CpuLayerSurface.ToByte(premultiplied.Y);
        byte b = CpuLayerSurface.ToByte(premultiplied.Z);
        byte a = CpuLayerSurface.ToByte(premultiplied.W);
        bool isZero = (r | g | b | a) == 0;

        var row = new byte[TileSize * 4];                    // one tile row of the color, copied into every tile row
        for (int i = 0; i < row.Length; i += 4)
        {
            row[i] = r;
            row[i + 1] = g;
            row[i + 2] = b;
            row[i + 3] = a;
        }

        ForEachTile(rect, (index, part) =>
        {
            byte[]? tile = _tiles[index];
            if (tile is null)
            {
                if (isZero) return;
                tile = Allocate(index);
            }

            for (int y = part.Y; y < part.Bottom; y++)
                row.AsSpan(0, part.Width * 4).CopyTo(tile.AsSpan(OffsetInTile(part.X, y), part.Width * 4));
            if (isZero) ReleaseIfEmpty(index);
        });
    }

    public byte[] ReadPixels(PixelRect rect)
    {
        rect = Check(rect);
        var result = new byte[checked(rect.Width * rect.Height * 4)];
        ForEachTile(rect, (index, part) =>
        {
            byte[]? tile = _tiles[index];
            if (tile is null) return;                        // transparent: the result array is already zero
            for (int y = part.Y; y < part.Bottom; y++)
                tile.AsSpan(OffsetInTile(part.X, y), part.Width * 4).CopyTo(result.AsSpan(((y - rect.Y) * rect.Width + (part.X - rect.X)) * 4));
        });
        return result;
    }

    public void WritePixels(PixelRect rect, byte[] rgba) => WritePixels(rect, rgba.AsSpan());

    public void WritePixels(PixelRect rect, ReadOnlySpan<byte> rgba)
    {
        rect = Check(rect);
        if (rgba.Length != rect.Width * rect.Height * 4) throw new ArgumentException("The array does not match the rectangle.", nameof(rgba));

        int stride = rect.Width * 4;
        // A lambda cannot capture a span, so the tiles are walked with a plain loop here.
        (int x0, int y0, int x1, int y1) = TilesOf(rect);
        for (int ty = y0; ty <= y1; ty++)
        for (int tx = x0; tx <= x1; tx++)
        {
            PixelRect part = TileRect(tx, ty).Intersect(rect);
            int index = ty * _columns + tx;
            byte[]? tile = _tiles[index];
            bool existed = tile is not null;

            if (tile is null)
            {
                if (IsAllZero(rgba, stride, rect, part)) continue;   // painting transparent pixels on a transparent tile costs nothing
                tile = Allocate(index);
            }

            for (int y = part.Y; y < part.Bottom; y++)
                rgba.Slice((y - rect.Y) * stride + (part.X - rect.X) * 4, part.Width * 4).CopyTo(tile.AsSpan(OffsetInTile(part.X, y), part.Width * 4));
            if (existed) ReleaseIfEmpty(index);
        }
    }

    /// <summary>Releases every tile that is entirely zero (<see cref="SetPixel"/> never releases). Returns how many were released.</summary>
    public int Trim()
    {
        int released = 0;
        for (int i = 0; i < _tiles.Length; i++)
        {
            if (_tiles[i] is { } tile && tile.AsSpan().IndexOfAnyExcept((byte)0) < 0)
            {
                _tiles[i] = null;
                AllocatedTiles--;
                released++;
            }
        }

        return released;
    }

    // ───────────── helpers ─────────────

    private byte[] Allocate(int index)
    {
        var tile = new byte[_tileBytes];
        _tiles[index] = tile;
        AllocatedTiles++;
        return tile;
    }

    private void ReleaseIfEmpty(int index)
    {
        if (_tiles[index] is { } tile && tile.AsSpan().IndexOfAnyExcept((byte)0) < 0)
        {
            _tiles[index] = null;
            AllocatedTiles--;
        }
    }

    private PixelRect TileRect(int tx, int ty) =>
        new PixelRect(tx << _shift, ty << _shift, TileSize, TileSize).Intersect(Bounds);

    private (int X0, int Y0, int X1, int Y1) TilesOf(PixelRect r) => (r.X >> _shift, r.Y >> _shift, (r.Right - 1) >> _shift, (r.Bottom - 1) >> _shift);

    /// <summary>Byte offset of pixel (x, y) inside its tile. Tiles are always stored with the full edge, even at the right/bottom border.</summary>
    private int OffsetInTile(int x, int y) => (((y & _mask) << _shift) + (x & _mask)) * 4;

    private void ForEachTile(PixelRect rect, Action<int, PixelRect> visit)
    {
        (int x0, int y0, int x1, int y1) = TilesOf(rect);
        for (int ty = y0; ty <= y1; ty++)
        for (int tx = x0; tx <= x1; tx++) visit(ty * _columns + tx, TileRect(tx, ty).Intersect(rect));
    }

    private static bool IsAllZero(ReadOnlySpan<byte> rgba, int stride, PixelRect source, PixelRect part)
    {
        for (int y = part.Y; y < part.Bottom; y++)
        {
            if (rgba.Slice((y - source.Y) * stride + (part.X - source.X) * 4, part.Width * 4).IndexOfAnyExcept((byte)0) >= 0) return false;
        }

        return true;
    }

    private PixelRect Check(PixelRect rect)
    {
        if (rect.IsEmpty || rect.X < 0 || rect.Y < 0 || rect.Right > Width || rect.Bottom > Height)
            throw new ArgumentOutOfRangeException(nameof(rect), "The rectangle must be non-empty and inside the surface.");
        return rect;
    }

    private void CheckPoint(int x, int y)
    {
        if ((uint)x >= (uint)Width || (uint)y >= (uint)Height) throw new ArgumentOutOfRangeException(nameof(x), "The pixel is outside the surface.");
    }
}

public sealed class TiledSurfaceFactory(int tileSize = TiledSurface.DefaultTileSize) : ILayerSurfaceFactory
{
    public ILayerSurface Create(int width, int height) => new TiledSurface(width, height, tileSize);
}

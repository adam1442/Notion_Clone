using System.Numerics;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Infinite;

/// <summary>
/// Lesson 36: pixels of ONE layer on an unbounded plane. Our design (not Photoshop's): the plane is addressed by WORLD coordinates
/// (signed ints, negative allowed) and stored in square tiles that exist only where something was painted, in a dictionary keyed by tile
/// coordinates. Premultiplied RGBA8, row order = increasing world Y (so "row 0 of a rectangle" is its top edge, like every surface so far).
///
/// "Infinite" is bounded on purpose: |x|, |y| ≤ <see cref="MaxCoordinate"/> = 2^23. A <c>float</c> has a 24-bit significand, so every
/// whole number up to 2^24 is exact and half-pixels are exact up to 2^23; beyond that a stroke point could not even be placed on a pixel centre.
/// This type is NOT an <see cref="ICpuPixels"/>: those have a Width and a Height that the whole engine clips to. The engine reaches these
/// pixels through <see cref="WindowSurface"/>, a finite rectangular view (see <see cref="Window"/>).
/// Threading: no lock. Same rule as <see cref="TiledSurface"/>.
/// </summary>
public sealed class InfiniteSurface
{
    public const int DefaultTileSize = 128;

    public const int MaxCoordinate = 1 << 23;

    /// <summary>The rectangle a pixel address may lie in: [-2^23, 2^23) on both axes.</summary>
    public static PixelRect Limits { get; } = new(-MaxCoordinate, -MaxCoordinate, 2 * MaxCoordinate, 2 * MaxCoordinate);

    private readonly Dictionary<(int Tx, int Ty), byte[]> _tiles = [];
    private readonly int _shift;
    private readonly int _mask;
    private readonly int _tileBytes;

    public InfiniteSurface(int tileSize = DefaultTileSize)
    {
        if (tileSize < 16 || tileSize > 1024 || !BitOperations.IsPow2(tileSize))
            throw new ArgumentOutOfRangeException(nameof(tileSize), "The tile size must be a power of two between 16 and 1024.");
        TileSize = tileSize;
        _shift = BitOperations.Log2((uint)tileSize);
        _mask = tileSize - 1;
        _tileBytes = tileSize * tileSize * 4;
    }

    public int TileSize { get; }

    public int AllocatedTiles => _tiles.Count;

    public long ResidentBytes => (long)_tiles.Count * _tileBytes;

    public bool IsTileAllocated(int tx, int ty) => _tiles.ContainsKey((tx, ty));

    /// <summary>World rectangle of tile (tx, ty). Tile coordinates are floor(x / tileSize): the tile left of the origin is -1, not 0.</summary>
    public PixelRect TileRect(int tx, int ty) => new(tx * TileSize, ty * TileSize, TileSize, TileSize);

    /// <summary>The world rectangle of every allocated tile, row by row (top to bottom, left to right) — deterministic order for saving.</summary>
    public IEnumerable<PixelRect> AllocatedTileRects() =>
        _tiles.Keys.OrderBy(k => k.Ty).ThenBy(k => k.Tx).Select(k => TileRect(k.Tx, k.Ty));

    public void Clear() => _tiles.Clear();

    /// <summary>A finite view of <paramref name="world"/> that the unchanged CPU engine can paint on. Local (0,0) is world (world.X, world.Y).</summary>
    public WindowSurface Window(PixelRect world) => new(this, world);

    internal byte[]? TileAt(int tx, int ty) => _tiles.GetValueOrDefault((tx, ty));

    internal int Shift => _shift;

    internal int Mask => _mask;

    public Vector4 Pixel(int x, int y)
    {
        CheckPoint(x, y);
        if (!_tiles.TryGetValue((x >> _shift, y >> _shift), out byte[]? tile)) return Vector4.Zero;
        int i = (((y & _mask) << _shift) + (x & _mask)) * 4;
        return new Vector4(tile[i], tile[i + 1], tile[i + 2], tile[i + 3]) / 255f;
    }

    public void SetPixel(int x, int y, Vector4 premultiplied)
    {
        CheckPoint(x, y);
        Span<byte> one =
        [
            CpuLayerSurface.ToByte(premultiplied.X),
            CpuLayerSurface.ToByte(premultiplied.Y),
            CpuLayerSurface.ToByte(premultiplied.Z),
            CpuLayerSurface.ToByte(premultiplied.W),
        ];
        WritePixels(new PixelRect(x, y, 1, 1), one);
    }

    /// <summary>Fills a rectangle with a straight (non-premultiplied) colour; it is premultiplied here. Memory: one row of the rectangle.</summary>
    public void Fill(PixelRect rect, Vector4 straight)
    {
        Check(rect);
        if (rect.IsEmpty) return;
        var row = new byte[rect.Width * 4];
        byte r = CpuLayerSurface.ToByte(straight.X * straight.W);
        byte g = CpuLayerSurface.ToByte(straight.Y * straight.W);
        byte b = CpuLayerSurface.ToByte(straight.Z * straight.W);
        byte a = CpuLayerSurface.ToByte(straight.W);
        for (int i = 0; i < row.Length; i += 4)
        {
            row[i] = r;
            row[i + 1] = g;
            row[i + 2] = b;
            row[i + 3] = a;
        }

        for (int y = rect.Y; y < rect.Bottom; y++) WritePixels(new PixelRect(rect.X, y, rect.Width, 1), row);
    }

    public byte[] ReadPixels(PixelRect rect)
    {
        Check(rect);
        var result = new byte[checked(rect.Width * rect.Height * 4)];
        if (rect.IsEmpty) return result;

        (int tx0, int ty0, int tx1, int ty1) = TilesOf(rect);
        for (int ty = ty0; ty <= ty1; ty++)
        for (int tx = tx0; tx <= tx1; tx++)
        {
            if (!_tiles.TryGetValue((tx, ty), out byte[]? tile)) continue;       // transparent: result is already zero
            PixelRect part = TileRect(tx, ty).Intersect(rect);
            for (int y = part.Y; y < part.Bottom; y++)
                tile.AsSpan(OffsetInTile(part.X, y), part.Width * 4).CopyTo(result.AsSpan(((y - rect.Y) * rect.Width + (part.X - rect.X)) * 4));
        }

        return result;
    }

    public void WritePixels(PixelRect rect, byte[] rgba) => WritePixels(rect, rgba.AsSpan());

    /// <summary>Writes premultiplied RGBA8. A tile that would stay all zero is never allocated, and a tile that becomes all zero is released.</summary>
    public void WritePixels(PixelRect rect, ReadOnlySpan<byte> rgba)
    {
        Check(rect);
        if (rect.IsEmpty) return;
        if (rgba.Length != checked(rect.Width * rect.Height * 4)) throw new ArgumentException("The length must be width * height * 4.", nameof(rgba));

        (int tx0, int ty0, int tx1, int ty1) = TilesOf(rect);
        for (int ty = ty0; ty <= ty1; ty++)
        for (int tx = tx0; tx <= tx1; tx++)
        {
            PixelRect part = TileRect(tx, ty).Intersect(rect);
            bool existed = _tiles.TryGetValue((tx, ty), out byte[]? tile);
            for (int y = part.Y; y < part.Bottom; y++)
            {
                ReadOnlySpan<byte> source = rgba.Slice(((y - rect.Y) * rect.Width + (part.X - rect.X)) * 4, part.Width * 4);
                if (tile is null)
                {
                    if (source.IndexOfAnyExcept((byte)0) < 0) continue;          // writing "nothing" onto "nothing"
                    tile = new byte[_tileBytes];
                    _tiles[(tx, ty)] = tile;
                }

                source.CopyTo(tile.AsSpan(OffsetInTile(part.X, y), part.Width * 4));
            }

            if (existed && tile is not null && tile.AsSpan().IndexOfAnyExcept((byte)0) < 0) _tiles.Remove((tx, ty));
        }
    }

    /// <summary>
    /// The tight rectangle around every pixel whose alpha is not 0 (<see cref="PixelRect.Empty"/> if there is none). This is the
    /// "content bounds" of the lesson; the optional document frame is a separate, user-chosen rectangle. Cost ∝ allocated tiles.
    /// </summary>
    public PixelRect ContentBounds()
    {
        PixelRect total = PixelRect.Empty;
        foreach (((int tx, int ty), byte[] tile) in _tiles)
        {
            int minX = TileSize, maxX = -1, minY = TileSize, maxY = -1;
            for (int y = 0; y < TileSize; y++)
            {
                for (int x = 0; x < TileSize; x++)
                {
                    if (tile[((y << _shift) + x) * 4 + 3] == 0) continue;
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    maxY = y;
                }
            }

            if (maxX < 0) continue;
            total = total.Union(new PixelRect(tx * TileSize + minX, ty * TileSize + minY, maxX - minX + 1, maxY - minY + 1));
        }

        return total;
    }

    private (int X0, int Y0, int X1, int Y1) TilesOf(PixelRect r) => (r.X >> _shift, r.Y >> _shift, (r.Right - 1) >> _shift, (r.Bottom - 1) >> _shift);

    private int OffsetInTile(int worldX, int worldY) => (((worldY & _mask) << _shift) + (worldX & _mask)) * 4;

    private static void CheckPoint(int x, int y)
    {
        if (x < -MaxCoordinate || x >= MaxCoordinate || y < -MaxCoordinate || y >= MaxCoordinate)
            throw new ArgumentOutOfRangeException(nameof(x), $"The pixel ({x}, {y}) is outside the limits ±{MaxCoordinate}.");
    }

    private static void Check(PixelRect rect)
    {
        if (rect.Width < 0 || rect.Height < 0) throw new ArgumentOutOfRangeException(nameof(rect), "The size must not be negative.");
        if (rect.IsEmpty) return;
        if (rect.Width > 2 * MaxCoordinate || rect.Height > 2 * MaxCoordinate
            || rect.X < -MaxCoordinate || rect.Y < -MaxCoordinate || rect.X > MaxCoordinate || rect.Y > MaxCoordinate
            || rect.Right > MaxCoordinate || rect.Bottom > MaxCoordinate)
            throw new ArgumentOutOfRangeException(nameof(rect), $"The rectangle {rect} is outside the limits ±{MaxCoordinate}.");
    }
}

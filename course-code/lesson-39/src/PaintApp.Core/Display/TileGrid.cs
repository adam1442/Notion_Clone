using PaintApp.Core.Geometry;

namespace PaintApp.Core.Display;

/// <summary>
/// Cuts a canvas into square tiles (lesson 33). The last column / row may be smaller. Pure arithmetic, no pixels.
///   Columns = ceil(width / tile)   Rows = ceil(height / tile)   index = ty * Columns + tx
/// 64 px is OUR starting choice (a 64×64 BGRA tile = 16 KB, about one L1 data cache); it was not measured on several machines.
/// </summary>
public sealed class TileGrid
{
    public const int DefaultTileSize = 64;

    public TileGrid(int width, int height, int tileSize = DefaultTileSize)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(width, 1);
        ArgumentOutOfRangeException.ThrowIfLessThan(height, 1);
        ArgumentOutOfRangeException.ThrowIfLessThan(tileSize, 8);
        Width = width;
        Height = height;
        TileSize = tileSize;
        Columns = (width + tileSize - 1) / tileSize;
        Rows = (height + tileSize - 1) / tileSize;
    }

    public int Width { get; }

    public int Height { get; }

    public int TileSize { get; }

    public int Columns { get; }

    public int Rows { get; }

    public int Count => Columns * Rows;

    public PixelRect Canvas => new(0, 0, Width, Height);

    public int IndexOf(int tx, int ty) => ty * Columns + tx;

    /// <summary>The pixels of one tile, already clipped to the canvas.</summary>
    public PixelRect TileRect(int tx, int ty)
    {
        if ((uint)tx >= (uint)Columns || (uint)ty >= (uint)Rows) throw new ArgumentOutOfRangeException(nameof(tx), "No such tile.");
        int x = tx * TileSize;
        int y = ty * TileSize;
        return new PixelRect(x, y, Math.Min(TileSize, Width - x), Math.Min(TileSize, Height - y));
    }

    /// <summary>The inclusive tile range a rectangle touches (after clipping to the canvas). False when nothing is inside the canvas.</summary>
    public bool TryRange(PixelRect rect, out int tx0, out int ty0, out int tx1, out int ty1)
    {
        PixelRect r = rect.Intersect(Canvas);
        if (r.IsEmpty)
        {
            tx0 = ty0 = tx1 = ty1 = 0;
            return false;
        }

        tx0 = r.X / TileSize;
        ty0 = r.Y / TileSize;
        tx1 = (r.Right - 1) / TileSize;
        ty1 = (r.Bottom - 1) / TileSize;
        return true;
    }
}

using PaintApp.Core.Geometry;

namespace PaintApp.Core.Display;

/// <summary>
/// "Which tiles changed since the last screen update" (lesson 33). One bool per tile.
/// Why not one rectangle (PixelRect.Union)? Two dabs at opposite corners (a mirrored stroke!) make a union as big as the canvas;
/// a set of tiles stays proportional to what really changed. Marking is O(tiles touched), taking is O(all tiles).
/// Not thread-safe: the window marks and flushes on the UI thread (lesson 34 hands work over with messages, not shared state).
/// </summary>
public sealed class DirtyTileSet
{
    private readonly bool[] _dirty;
    private int _count;

    public DirtyTileSet(TileGrid grid)
    {
        Grid = grid ?? throw new ArgumentNullException(nameof(grid));
        _dirty = new bool[grid.Count];
    }

    public TileGrid Grid { get; }

    public int Count => _count;

    public bool IsEmpty => _count == 0;

    public bool IsDirty(int tx, int ty) => _dirty[Grid.IndexOf(tx, ty)];

    /// <summary>Marks every tile the rectangle touches (the rectangle is clipped to the canvas; an outside or empty rectangle marks nothing).</summary>
    public void Mark(PixelRect rect)
    {
        if (!Grid.TryRange(rect, out int tx0, out int ty0, out int tx1, out int ty1)) return;
        for (int ty = ty0; ty <= ty1; ty++)
        {
            int row = ty * Grid.Columns;
            for (int tx = tx0; tx <= tx1; tx++)
            {
                if (_dirty[row + tx]) continue;
                _dirty[row + tx] = true;
                _count++;
            }
        }
    }

    public void MarkAll()
    {
        Array.Fill(_dirty, true);
        _count = _dirty.Length;
    }

    /// <summary>Adds every tile of <paramref name="other"/> (same grid size required).</summary>
    public void MarkAll(DirtyTileSet other)
    {
        ArgumentNullException.ThrowIfNull(other);
        if (other.Grid.Columns != Grid.Columns || other.Grid.Rows != Grid.Rows) throw new ArgumentException("The two sets use different grids.", nameof(other));
        for (int i = 0; i < _dirty.Length; i++)
        {
            if (!other._dirty[i] || _dirty[i]) continue;
            _dirty[i] = true;
            _count++;
        }
    }

    public void Clear()
    {
        if (_count == 0) return;
        Array.Clear(_dirty);
        _count = 0;
    }

    /// <summary>
    /// Empties the set and returns its tiles as rectangles: in every tile row, neighbours that are both dirty are joined into one run
    /// (one rectangle = one bitmap upload instead of many). Order: top to bottom, left to right. Returns how many TILES were dirty.
    /// </summary>
    public int TakeRuns(List<PixelRect> runs)
    {
        ArgumentNullException.ThrowIfNull(runs);
        int tiles = _count;
        if (tiles == 0) return 0;

        for (int ty = 0; ty < Grid.Rows; ty++)
        {
            int tx = 0;
            while (tx < Grid.Columns)
            {
                if (!_dirty[Grid.IndexOf(tx, ty)]) { tx++; continue; }
                int start = tx;
                while (tx < Grid.Columns && _dirty[Grid.IndexOf(tx, ty)]) tx++;
                PixelRect first = Grid.TileRect(start, ty);
                PixelRect last = Grid.TileRect(tx - 1, ty);
                runs.Add(new PixelRect(first.X, first.Y, last.Right - first.X, first.Height));
            }
        }

        Clear();
        return tiles;
    }
}

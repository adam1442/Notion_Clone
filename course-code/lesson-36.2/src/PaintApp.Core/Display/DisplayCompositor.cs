using PaintApp.Core.App;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Display;

/// <summary>What one <see cref="DisplayCompositor.Flush"/> did (the numbers the tests and the status bar can show).</summary>
public readonly record struct FlushStats(int Tiles, int Runs, long Pixels)
{
    public static FlushStats None => default;
}

/// <summary>
/// The screen copy of the document, updated by TILES (lesson 33). It owns the BGRA buffer, the dirty set, and nothing else:
///   Invalidate(rect)  →  marks tiles (cheap, any number of times per frame)
///   Flush(upload)     →  recomputes ONLY the dirty tiles with <see cref="DocumentRaster.Refresh"/> (the same per-pixel code as before,
///                         so the picture is identical to a full refresh), then calls upload(run) once per joined run.
/// The contract: whoever changes a pixel of the document must invalidate a rectangle that contains it. An un-invalidated change is not shown
/// (the "stale tile" bug; a test shows it on purpose).
/// </summary>
public sealed class DisplayCompositor
{
    private readonly PaintDocument _document;
    private readonly DirtyTileSet _dirty;
    private readonly List<PixelRect> _runs = new(32);

    public DisplayCompositor(PaintDocument document, int tileSize = TileGrid.DefaultTileSize)
    {
        _document = document ?? throw new ArgumentNullException(nameof(document));
        Grid = new TileGrid(document.Size.Width, document.Size.Height, tileSize);
        _dirty = new DirtyTileSet(Grid);
        Bgra = new byte[document.Size.Width * document.Size.Height * 4];
        _dirty.MarkAll();                                  // nothing was ever drawn: everything must be computed once
    }

    public TileGrid Grid { get; }

    /// <summary>BGRA8, row 0 = top, stride = width * 4 (the format of WPF's Bgr32).</summary>
    public byte[] Bgra { get; }

    public bool HasDirty => !_dirty.IsEmpty;

    public int DirtyTiles => _dirty.Count;

    public FlushStats LastFlush { get; private set; }

    public void Invalidate(PixelRect rect) => _dirty.Mark(rect);

    public void Invalidate(DirtyTileSet tiles) => _dirty.MarkAll(tiles);

    public void InvalidateAll() => _dirty.MarkAll();

    /// <summary>Recomputes the dirty tiles. <paramref name="upload"/> gets each joined run (canvas pixels) after its pixels are ready. Nothing dirty = nothing done.</summary>
    public FlushStats Flush(Action<PixelRect>? upload = null)
    {
        if (_dirty.IsEmpty) return LastFlush = FlushStats.None;

        _runs.Clear();
        int tiles = _dirty.TakeRuns(_runs);
        long pixels = 0;
        foreach (PixelRect run in _runs)
        {
            DocumentRaster.Refresh(_document, run, Bgra);
            upload?.Invoke(run);
            pixels += (long)run.Width * run.Height;
        }

        return LastFlush = new FlushStats(tiles, _runs.Count, pixels);
    }
}

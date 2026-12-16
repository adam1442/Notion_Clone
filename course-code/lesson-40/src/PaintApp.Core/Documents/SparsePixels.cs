using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Documents;

/// <summary>How the pixels of a layer or mask go into a snapshot (lesson 36c). <see cref="Dense"/> = the whole surface; <see cref="Sparse"/> = only the tiles that are not fully transparent.</summary>
public enum PixelStorage
{
    Dense,
    Sparse,
}

/// <summary>One tile of a sparse surface: tile column/row <see cref="Tx"/>, <see cref="Ty"/> on the FILE grid, rows top-first, premultiplied RGBA8, clipped to the surface.</summary>
public sealed record PixelTile(int Tx, int Ty, byte[] Pixels);

/// <summary>
/// The pixels of one surface as a list of non-empty tiles (our design, file version 3). "Empty" means every byte is 0, which is exactly what a fresh surface
/// contains, so leaving a tile out and creating a new surface give the same pixels. That is why the rule needs no extra flag and is correct for masks too
/// (a mask that hides everything is all zero as well; a "reveal all" mask is all 255 and is simply stored).
/// The file grid is fixed (<see cref="TileSize"/> = 256) and is NOT the grid of <see cref="TiledSurface"/> (128): the file must not change when an in-memory choice changes.
/// Tiles at the right and bottom edge are clipped (a 600-px-wide canvas has a last column of 88 px), so no byte outside the canvas is stored.
/// </summary>
public sealed class SparsePixels
{
    public const int TileSize = 256;

    public SparsePixels(int width, int height, IReadOnlyList<PixelTile> tiles)
    {
        ArgumentNullException.ThrowIfNull(tiles);
        if (width < 1 || height < 1) throw new ArgumentOutOfRangeException(nameof(width), "The size must be positive.");
        Width = width;
        Height = height;
        var seen = new HashSet<(int, int)>();
        foreach (PixelTile t in tiles)
        {
            if (t.Tx < 0 || t.Tx >= Columns(width) || t.Ty < 0 || t.Ty >= Rows(height)) throw new ArgumentException($"Tile ({t.Tx}, {t.Ty}) is outside the surface.", nameof(tiles));
            if (!seen.Add((t.Tx, t.Ty))) throw new ArgumentException($"Tile ({t.Tx}, {t.Ty}) appears twice.", nameof(tiles));
            PixelRect r = TileRect(t.Tx, t.Ty, width, height);
            if (t.Pixels.Length != r.Width * r.Height * 4) throw new ArgumentException($"Tile ({t.Tx}, {t.Ty}) must have {r.Width * r.Height * 4} bytes.", nameof(tiles));
        }

        Tiles = tiles;
    }

    public int Width { get; }

    public int Height { get; }

    /// <summary>Row by row (Ty, then Tx). The order is part of the file: the same pixels always give the same bytes.</summary>
    public IReadOnlyList<PixelTile> Tiles { get; }

    public long StoredBytes => Tiles.Sum(t => (long)t.Pixels.Length);

    public static int Columns(int width) => (width + TileSize - 1) / TileSize;

    public static int Rows(int height) => (height + TileSize - 1) / TileSize;

    /// <summary>The pixel rectangle of a tile, clipped to a <paramref name="width"/> × <paramref name="height"/> surface.</summary>
    public static PixelRect TileRect(int tx, int ty, int width, int height) =>
        new(tx * TileSize, ty * TileSize, Math.Min(TileSize, width - tx * TileSize), Math.Min(TileSize, height - ty * TileSize));

    /// <summary>
    /// Reads the surface and keeps the non-empty tiles. A <see cref="TiledSurface"/> says where it has memory, so only those file tiles are read
    /// (a 16384² surface with one dab reads one tile, not 4096). Any other surface is scanned tile by tile.
    /// A bottom-first surface (the GPU) is read whole and flipped, because a tile of a flipped image is not the flipped tile of the image.
    /// </summary>
    public static SparsePixels Capture(ILayerSurface surface, SurfaceRowOrder order)
    {
        ArgumentNullException.ThrowIfNull(surface);
        int width = surface.Width;
        int height = surface.Height;
        if (order == SurfaceRowOrder.BottomFirst)
            return FromDense(PixelRows.FlipVertical(surface.ReadPixels(new PixelRect(0, 0, width, height)), width, height), width, height);

        var cells = new SortedSet<(int Ty, int Tx)>();
        if (surface is TiledSurface tiled)
        {
            foreach (PixelRect r in tiled.AllocatedTileRects())
            {
                for (int ty = r.Y / TileSize; ty <= (r.Bottom - 1) / TileSize; ty++)
                {
                    for (int tx = r.X / TileSize; tx <= (r.Right - 1) / TileSize; tx++) cells.Add((ty, tx));
                }
            }
        }
        else
        {
            for (int ty = 0; ty < Rows(height); ty++)
            {
                for (int tx = 0; tx < Columns(width); tx++) cells.Add((ty, tx));
            }
        }

        var tiles = new List<PixelTile>();
        foreach ((int ty, int tx) in cells)
        {
            byte[] bytes = surface.ReadPixels(TileRect(tx, ty, width, height));
            if (!IsAllZero(bytes)) tiles.Add(new PixelTile(tx, ty, bytes));
        }

        return new SparsePixels(width, height, tiles);
    }

    /// <summary>Cuts a whole top-first image into tiles and drops the empty ones.</summary>
    public static SparsePixels FromDense(byte[] topFirstRgba, int width, int height)
    {
        ArgumentNullException.ThrowIfNull(topFirstRgba);
        if (topFirstRgba.Length != checked(width * height * 4)) throw new ArgumentException("The array does not match width and height.", nameof(topFirstRgba));

        var tiles = new List<PixelTile>();
        for (int ty = 0; ty < Rows(height); ty++)
        {
            for (int tx = 0; tx < Columns(width); tx++)
            {
                PixelRect r = TileRect(tx, ty, width, height);
                var buffer = new byte[r.Width * r.Height * 4];
                for (int y = 0; y < r.Height; y++)
                    Buffer.BlockCopy(topFirstRgba, ((r.Y + y) * width + r.X) * 4, buffer, y * r.Width * 4, r.Width * 4);
                if (!IsAllZero(buffer)) tiles.Add(new PixelTile(tx, ty, buffer));
            }
        }

        return new SparsePixels(width, height, tiles);
    }

    /// <summary>The whole top-first image: zero everywhere except the stored tiles.</summary>
    public byte[] ToDense()
    {
        var dense = new byte[checked(Width * Height * 4)];
        foreach (PixelTile t in Tiles)
        {
            PixelRect r = TileRect(t.Tx, t.Ty, Width, Height);
            for (int y = 0; y < r.Height; y++)
                Buffer.BlockCopy(t.Pixels, y * r.Width * 4, dense, ((r.Y + y) * Width + r.X) * 4, r.Width * 4);
        }

        return dense;
    }

    /// <summary>The bytes of the <c>.tiles</c> entry: the tiles back to back, in <see cref="Tiles"/> order. Where each one starts follows from the list of cells and the canvas size.</summary>
    public byte[] Pack()
    {
        var data = new byte[checked((int)StoredBytes)];
        int offset = 0;
        foreach (PixelTile t in Tiles)
        {
            Buffer.BlockCopy(t.Pixels, 0, data, offset, t.Pixels.Length);
            offset += t.Pixels.Length;
        }

        return data;
    }

    /// <summary>The inverse of <see cref="Pack"/>. The length must match the cells exactly (the reader has checked it; this checks again because it is public).</summary>
    public static SparsePixels Unpack(IReadOnlyList<(int Tx, int Ty)> cells, byte[] data, int width, int height)
    {
        ArgumentNullException.ThrowIfNull(cells);
        ArgumentNullException.ThrowIfNull(data);
        var tiles = new List<PixelTile>(cells.Count);
        long offset = 0;
        foreach ((int tx, int ty) in cells)
        {
            PixelRect r = TileRect(tx, ty, width, height);
            int length = r.Width * r.Height * 4;
            if (offset + length > data.Length) throw new ArgumentException("The data is shorter than the cells need.", nameof(data));
            tiles.Add(new PixelTile(tx, ty, data.AsSpan((int)offset, length).ToArray()));
            offset += length;
        }

        if (offset != data.Length) throw new ArgumentException("The data is longer than the cells need.", nameof(data));
        return new SparsePixels(width, height, tiles);
    }

    /// <summary>Bytes of a <c>.tiles</c> entry for these cells on this canvas.</summary>
    public static long ExpectedBytes(IEnumerable<(int Tx, int Ty)> cells, int width, int height)
    {
        long total = 0;
        foreach ((int tx, int ty) in cells)
        {
            PixelRect r = TileRect(tx, ty, width, height);
            total += (long)r.Width * r.Height * 4;
        }

        return total;
    }

    private static bool IsAllZero(byte[] bytes) => bytes.AsSpan().IndexOfAnyExcept((byte)0) < 0;
}

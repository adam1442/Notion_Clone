using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.App;

/// <summary>
/// "Copy on first touch": remembers the ORIGINAL pixels of a layer in square tiles, but only the tiles a stroke really touches.
/// Before: every stroke copied the whole layer (1920×1080 → 8 MB, 4K → 33 MB) just to be able to undo / cancel.
/// Now:    cost ∝ stroke area. Contract: <see cref="Capture"/> must be called for a rectangle BEFORE that rectangle is modified.
/// A tile that was never captured has never been modified, so <see cref="Crop"/> may read it from the surface directly.
/// </summary>
public sealed class TileSnapshot(ILayerSurface surface, int tileSize = 128)
{
    private readonly Dictionary<(int Tx, int Ty), byte[]> _tiles = [];

    public int TileSize => tileSize;

    public int CapturedTiles => _tiles.Count;

    private PixelRect TileRect(int tx, int ty) =>
        new PixelRect(tx * tileSize, ty * tileSize, tileSize, tileSize).Intersect(new PixelRect(0, 0, surface.Width, surface.Height));

    private (int X0, int Y0, int X1, int Y1) TilesOf(PixelRect r) => (r.X / tileSize, r.Y / tileSize, (r.Right - 1) / tileSize, (r.Bottom - 1) / tileSize);

    public void Capture(PixelRect rect)
    {
        PixelRect r = rect.Intersect(new PixelRect(0, 0, surface.Width, surface.Height));
        if (r.IsEmpty) return;
        (int x0, int y0, int x1, int y1) = TilesOf(r);
        for (int ty = y0; ty <= y1; ty++)
        for (int tx = x0; tx <= x1; tx++)
        {
            if (!_tiles.ContainsKey((tx, ty))) _tiles[(tx, ty)] = surface.ReadPixels(TileRect(tx, ty));
        }
    }

    /// <summary>The original pixels (RGBA8 as stored by the surface, row 0 first) of <paramref name="rect"/>, which must lie inside the surface.</summary>
    public byte[] Crop(PixelRect rect)
    {
        var part = new byte[rect.Width * rect.Height * 4];
        CropInto(part, rect);
        return part;
    }

    /// <summary>Lesson 32d: <see cref="Crop"/> into a caller-owned buffer (at least <c>width × height × 4</c> bytes). Every byte of the rectangle is written.</summary>
    public void CropInto(byte[] destination, PixelRect rect)
    {
        if (rect.IsEmpty) return;
        if (destination.Length < rect.Width * rect.Height * 4) throw new ArgumentException("The buffer is smaller than width * height * 4.", nameof(destination));
        (int x0, int y0, int x1, int y1) = TilesOf(rect);
        for (int ty = y0; ty <= y1; ty++)
        for (int tx = x0; tx <= x1; tx++)
        {
            PixelRect tile = TileRect(tx, ty);
            PixelRect o = tile.Intersect(rect);
            if (o.IsEmpty) continue;

            bool captured = _tiles.TryGetValue((tx, ty), out byte[]? source);
            source ??= surface.ReadPixels(o);                       // never touched = still original
            int sourceStride = (captured ? tile.Width : o.Width) * 4;
            int sourceStart = captured ? ((o.Y - tile.Y) * tile.Width + (o.X - tile.X)) * 4 : 0;
            for (int row = 0; row < o.Height; row++)
                Buffer.BlockCopy(source, sourceStart + row * sourceStride, destination, ((o.Y - rect.Y + row) * rect.Width + (o.X - rect.X)) * 4, o.Width * 4);
        }
    }
}

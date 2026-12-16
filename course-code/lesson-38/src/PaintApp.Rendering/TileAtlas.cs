using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Gpu;

namespace PaintApp.Rendering;

/// <summary>
/// One texture that holds up to <c>columns × rows</c> tiles of a sparse layer (lesson 38). Which tile sits in which slot is decided by the tested
/// <see cref="TileResidency"/> (LRU); this class only copies pixels when it says "upload". A shader that draws the layer looks up
/// <c>slot → (column, row)</c> and samples this one texture, so a 16K×16K layer needs only the tiles that are on screen.
/// </summary>
public sealed class TileAtlas : IDisposable
{
    public TileAtlas(int tileSize, int columns, int rows)
    {
        TileSize = tileSize;
        Columns = columns;
        Rows = rows;
        Target = new RenderTarget(columns * tileSize, rows * tileSize);
        Target.Clear(0f, 0f, 0f, 0f);
        Residency = new TileResidency(columns * rows);
    }

    public int TileSize { get; }

    public int Columns { get; }

    public int Rows { get; }

    public RenderTarget Target { get; }

    public TileResidency Residency { get; }

    /// <summary>Top-left corner of a slot inside the atlas, in pixels.</summary>
    public (int X, int Y) Origin(int slot) => (slot % Columns * TileSize, slot / Columns * TileSize);

    /// <summary>Makes sure the tile is resident and current and returns its slot. <paramref name="topFirst"/> is only called when an upload is needed (so a resident tile costs no CPU work).</summary>
    public int Touch(AtlasTileKey key, Func<byte[]> topFirst)
    {
        ResidencyResult result = Residency.Request(key);
        if (result.NeedsUpload)
        {
            (int x, int y) = Origin(result.Slot);
            GpuImage.UploadRect(Target, x, y, TileSize, TileSize, topFirst());
        }

        return result.Slot;
    }

    public byte[] ReadSlot(int slot)
    {
        (int x, int y) = Origin(slot);
        return GpuImage.ReadRect(Target, x, y, TileSize, TileSize);
    }

    public void Dispose() => Target.Dispose();
}

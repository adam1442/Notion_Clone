using PaintApp.Core.Layers;

namespace PaintApp.Core.Diagnostics;

/// <summary>Lesson 35b: a few lines about which surface kind is in use and what the active layer costs. Pure text, so it is testable without a window.</summary>
public static class SurfaceInfo
{
    public static string Describe(ILayerSurfaceFactory factory, ILayerSurface? active)
    {
        string kind = SurfaceFactories.NameOf(factory);
        string head = $"Surface kind: {kind} (set PAINTAPP_SURFACE=cpu or tiled before starting the app to change it)";
        if (active is null) return head + "\nNo active layer.";

        double dense = active.Width * (double)active.Height * 4 / (1024 * 1024);
        string size = $"{active.Width}×{active.Height}";
        return active switch
        {
            TiledSurface t =>
                $"{head}\nActive layer {size}: {t.AllocatedTiles} of {t.TileColumns * t.TileRows} tiles of {t.TileSize}×{t.TileSize} allocated, " +
                $"{t.ResidentBytes / (1024.0 * 1024):F2} MB resident (a dense array would be {dense:F1} MB).",
            _ => $"{head}\nActive layer {size}: dense array, {dense:F1} MB.",
        };
    }
}

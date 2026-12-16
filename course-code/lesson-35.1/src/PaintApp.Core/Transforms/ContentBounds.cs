using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Transforms;

/// <summary>
/// The smallest rectangle that holds every pixel with alpha &gt; 0 (lesson 32b, our design). Ctrl+T without a selection lifts THIS, not the
/// whole canvas: handles hug the drawing, and the cost of a preview follows the drawing, not the canvas (measured in the lesson: a 4096² layer
/// with a 500 px drawing previews ~50× faster than with a canvas-sized box). Read in bands so a 4096² layer never needs a 64 MB copy.
/// </summary>
public static class ContentBounds
{
    private const int BandRows = 128;

    public static PixelRect Of(ILayerSurface layer, SurfaceRowOrder order)
    {
        int minX = layer.Width, minY = layer.Height, maxX = -1, maxY = -1;
        for (int y0 = 0; y0 < layer.Height; y0 += BandRows)
        {
            int rows = Math.Min(BandRows, layer.Height - y0);
            byte[] band = layer.ReadPixels(new PixelRect(0, y0, layer.Width, rows));
            for (int r = 0; r < rows; r++)
            {
                int y = order == SurfaceRowOrder.TopFirst ? y0 + r : y0 + rows - 1 - r;
                int row = r * layer.Width * 4;
                for (int x = 0; x < layer.Width; x++)
                {
                    if (band[row + x * 4 + 3] == 0) continue;
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }

        return maxX < 0 ? PixelRect.Empty : new PixelRect(minX, minY, maxX - minX + 1, maxY - minY + 1);
    }
}

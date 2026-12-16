namespace PaintApp.Core.Documents;

/// <summary>
/// The row order a surface uses for <c>ReadPixels</c>/<c>WritePixels</c>. <c>CpuLayerSurface</c> is top-first; <c>GpuLayerSurface</c> is bottom-first
/// (glReadPixels). The FILE is always top-first, so the order is a parameter of capture and load, never a property of the file.
/// </summary>
public enum SurfaceRowOrder
{
    TopFirst,
    BottomFirst,
}

public static class PixelRows
{
    /// <summary>Returns a copy with the rows in reverse order. Applying it twice gives the original.</summary>
    public static byte[] FlipVertical(byte[] rgba, int width, int height)
    {
        int stride = checked(width * 4);
        if (rgba.Length != checked(stride * height)) throw new ArgumentException("The array does not match width and height.", nameof(rgba));

        var result = new byte[rgba.Length];
        for (int row = 0; row < height; row++)
            Buffer.BlockCopy(rgba, row * stride, result, (height - 1 - row) * stride, stride);
        return result;
    }

    /// <summary>Converts between a surface's order and the file's (top-first) order. The conversion is its own inverse.</summary>
    public static byte[] Convert(byte[] rgba, int width, int height, SurfaceRowOrder order) =>
        order == SurfaceRowOrder.TopFirst ? rgba : FlipVertical(rgba, width, height);
}

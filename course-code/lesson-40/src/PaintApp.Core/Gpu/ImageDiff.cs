namespace PaintApp.Core.Gpu;

/// <summary>The numbers a CPU-vs-GPU comparison reports (lesson 38). Levels are 8-bit: 1 level = 1/255.</summary>
public readonly record struct ImageDiffResult(int MaxDelta, double MeanDelta, int DifferingPixels, int WorstPixel)
{
    public bool Within(int tolerance) => MaxDelta <= tolerance;

    public override string ToString() => $"max Δ {MaxDelta}/255, mean Δ {MeanDelta:0.000}, {DifferingPixels} px differ, worst px #{WorstPixel}";
}

/// <summary>Per-channel comparison of two RGBA8 images of the same size. Both are compared as they are (premultiplied vs premultiplied).</summary>
public static class ImageDiff
{
    public static ImageDiffResult Compare(ReadOnlySpan<byte> expected, ReadOnlySpan<byte> actual, int tolerance = 0)
    {
        if (expected.Length != actual.Length || expected.Length % 4 != 0)
            throw new ArgumentException($"Both images must be RGBA8 of the same size ({expected.Length} vs {actual.Length} bytes).");

        int max = 0, differing = 0, worst = 0;
        long sum = 0;
        for (int p = 0; p < expected.Length / 4; p++)
        {
            int pixelMax = 0;
            for (int c = 0; c < 4; c++)
            {
                int d = Math.Abs(expected[p * 4 + c] - actual[p * 4 + c]);
                sum += d;
                pixelMax = Math.Max(pixelMax, d);
            }

            if (pixelMax > tolerance) differing++;
            if (pixelMax > max)
            {
                max = pixelMax;
                worst = p;
            }
        }

        return new ImageDiffResult(max, expected.Length == 0 ? 0 : (double)sum / expected.Length, differing, worst);
    }

    /// <summary>A heat map of the difference: black = equal, red grows with the delta (a delta of 8 levels or more is full red). Useful next to the two images in a report.</summary>
    public static byte[] HeatMap(ReadOnlySpan<byte> expected, ReadOnlySpan<byte> actual)
    {
        var heat = new byte[expected.Length];
        for (int p = 0; p < expected.Length / 4; p++)
        {
            int d = 0;
            for (int c = 0; c < 4; c++) d = Math.Max(d, Math.Abs(expected[p * 4 + c] - actual[p * 4 + c]));
            heat[p * 4] = (byte)Math.Min(255, d * 32);
            heat[p * 4 + 3] = 255;
        }

        return heat;
    }
}

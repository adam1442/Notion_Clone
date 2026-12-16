namespace PaintApp.Core.Brushes.Tip;

/// <summary>
/// Single-channel alpha image used as a brush tip. Row 0 is the TOP of the tip (local y = -1).
/// Immutable: the constructor copies the data.
/// </summary>
public sealed class TipMask
{
    private readonly byte[] _alpha;

    public int Width { get; }

    public int Height { get; }

    public TipMask(int width, int height, ReadOnlySpan<byte> alpha)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(width);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(height);
        if (alpha.Length != width * height)
            throw new ArgumentException($"Expected {width * height} bytes, got {alpha.Length}.", nameof(alpha));

        Width = width;
        Height = height;
        _alpha = alpha.ToArray();
    }

    public ReadOnlySpan<byte> Alpha => _alpha;

    /// <summary>A copy of the pixels (for GPU upload).</summary>
    public byte[] ToArray() => (byte[])_alpha.Clone();

    /// <summary>Bilinear sample, u and v in 0..1 over the whole image (texel centers at half-texels), clamped at the edges. Returns 0..1.</summary>
    public float Sample(float u, float v)
    {
        float x = u * Width - 0.5f;
        float y = v * Height - 0.5f;
        int x0 = (int)MathF.Floor(x);
        int y0 = (int)MathF.Floor(y);
        float fx = x - x0;
        float fy = y - y0;

        float top = float.Lerp(Texel(x0, y0), Texel(x0 + 1, y0), fx);
        float bottom = float.Lerp(Texel(x0, y0 + 1), Texel(x0 + 1, y0 + 1), fx);
        return float.Lerp(top, bottom, fy);
    }

    private float Texel(int x, int y) =>
        _alpha[Math.Clamp(y, 0, Height - 1) * Width + Math.Clamp(x, 0, Width - 1)] / 255f;

    /// <summary>Builds a square mask from f(x, y) in -1..1 (y = -1 is the top), result clamped to 0..1.</summary>
    public static TipMask FromFunction(int size, Func<float, float, float> alphaAt)
    {
        var data = new byte[size * size];
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                float nx = (x + 0.5f) / size * 2f - 1f;
                float ny = (y + 0.5f) / size * 2f - 1f;
                data[y * size + x] = (byte)MathF.Round(Math.Clamp(alphaAt(nx, ny), 0f, 1f) * 255f);
            }
        }
        return new TipMask(size, size, data);
    }
}

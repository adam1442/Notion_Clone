namespace PaintApp.Core.Brushes.Patterns;

/// <summary>
/// A tileable single-channel (0..255) pattern used by the Texture parameter. Row 0 is the top row.
/// Immutable after construction: it is shared between brush clones and uploaded to the GPU once.
/// </summary>
public sealed class TexturePattern
{
    private readonly byte[] _data;

    public TexturePattern(int width, int height, ReadOnlySpan<byte> data)
    {
        if (width < 1 || height < 1) throw new ArgumentOutOfRangeException(nameof(width), "Pattern must be at least 1x1.");
        if (data.Length != width * height) throw new ArgumentException("data.Length must equal width * height.", nameof(data));
        Width = width;
        Height = height;
        _data = data.ToArray();
    }

    public int Width { get; }

    public int Height { get; }

    /// <summary>Value 0..1 at a texel; coordinates wrap in both directions (also for negative numbers).</summary>
    public float At(int x, int y)
    {
        int wx = ((x % Width) + Width) % Width;
        int wy = ((y % Height) + Height) % Height;
        return _data[wy * Width + wx] / 255f;
    }

    public byte[] ToArray() => (byte[])_data.Clone();

    /// <summary>Smooth value noise on a wrapping lattice (so it tiles), stretched to the full 0..255 range. Same seed, same pattern.</summary>
    public static TexturePattern Noise(int size = 64, int lattice = 8, uint seed = 1)
    {
        var values = new float[size * size];
        float min = float.MaxValue, max = float.MinValue;
        for (int y = 0; y < size; y++)
        {
            for (int x = 0; x < size; x++)
            {
                float u = x * lattice / (float)size, v = y * lattice / (float)size;
                int ix = (int)MathF.Floor(u), iy = (int)MathF.Floor(v);
                float fx = Smooth(u - ix), fy = Smooth(v - iy);
                float top = Lerp(Cell(ix, iy, lattice, seed), Cell(ix + 1, iy, lattice, seed), fx);
                float bottom = Lerp(Cell(ix, iy + 1, lattice, seed), Cell(ix + 1, iy + 1, lattice, seed), fx);
                float value = Lerp(top, bottom, fy);
                values[y * size + x] = value;
                min = MathF.Min(min, value);
                max = MathF.Max(max, value);
            }
        }

        var bytes = new byte[values.Length];
        float range = MathF.Max(max - min, 1e-6f);
        for (int i = 0; i < bytes.Length; i++) bytes[i] = (byte)MathF.Round((values[i] - min) / range * 255f);
        return new TexturePattern(size, size, bytes);
    }

    /// <summary>Crossing threads, like canvas. Tiles exactly.</summary>
    public static TexturePattern Weave(int size = 32, int threads = 4) =>
        Generate(size, (x, y) =>
            0.5f + 0.25f * (MathF.Sin(MathF.Tau * threads * x / size) + MathF.Sin(MathF.Tau * threads * y / size)));

    /// <summary>One soft dot per tile (a halftone-like grain).</summary>
    public static TexturePattern Dots(int size = 16) =>
        Generate(size, (x, y) =>
        {
            float dx = x + 0.5f - size / 2f, dy = y + 0.5f - size / 2f;
            return 1f - MathF.Min(1f, MathF.Sqrt(dx * dx + dy * dy) / (size * 0.45f));
        });

    private static TexturePattern Generate(int size, Func<int, int, float> value)
    {
        var bytes = new byte[size * size];
        for (int y = 0; y < size; y++)
            for (int x = 0; x < size; x++)
                bytes[y * size + x] = (byte)MathF.Round(Math.Clamp(value(x, y), 0f, 1f) * 255f);
        return new TexturePattern(size, size, bytes);
    }

    private static float Smooth(float t) => t * t * (3f - 2f * t);

    private static float Lerp(float a, float b, float t) => a + (b - a) * t;

    /// <summary>Hash of a lattice point (wrapped), 0..1. Integer-only: identical on every machine.</summary>
    private static float Cell(int x, int y, int lattice, uint seed)
    {
        uint h = (uint)(((x % lattice) + lattice) % lattice) * 73856093u ^ (uint)(((y % lattice) + lattice) % lattice) * 19349663u ^ seed * 83492791u;
        h ^= h >> 16;
        h *= 0x7feb352du;
        h ^= h >> 15;
        h *= 0x846ca68bu;
        h ^= h >> 16;
        return (h & 0xFFFFFF) / (float)0x1000000;
    }
}

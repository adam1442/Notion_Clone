using PaintApp.Core.Geometry;

namespace PaintApp.Core.Selection;

/// <summary>How a new shape is combined with the current selection (our design; Photoshop names: New, Add, Subtract, Intersect).</summary>
public enum SelectionOp
{
    Replace,
    Add,
    Subtract,
    Intersect,
}

/// <summary>
/// Soft selection: one coverage byte (0 = not selected, 255 = fully selected) per canvas pixel, row 0 = TOP.
/// Immutable: every operation returns a new mask, so history can keep plain references (undo = swap the reference).
/// </summary>
public sealed class SelectionMask
{
    private readonly byte[] _coverage;
    private PixelRect? _bounds;

    public SelectionMask(int width, int height, ReadOnlySpan<byte> coverage)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(width);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(height);
        if (coverage.Length != checked(width * height))
            throw new ArgumentException($"Expected {width * height} bytes, got {coverage.Length}.", nameof(coverage));

        Width = width;
        Height = height;
        _coverage = coverage.ToArray();
    }

    public int Width { get; }

    public int Height { get; }

    public ReadOnlySpan<byte> Coverage => _coverage;

    /// <summary>Coverage of one pixel; 0 outside the canvas.</summary>
    public byte this[int x, int y] =>
        (uint)x < (uint)Width && (uint)y < (uint)Height ? _coverage[y * Width + x] : (byte)0;

    public long SizeInBytes => _coverage.LongLength;

    public static SelectionMask Empty(int width, int height) => new(width, height, new byte[checked(width * height)]);

    public static SelectionMask All(int width, int height)
    {
        var data = new byte[checked(width * height)];
        Array.Fill(data, (byte)255);
        return new SelectionMask(width, height, data);
    }

    /// <summary>Tight rectangle around every pixel with coverage &gt; 0 (empty rect if there is none).</summary>
    public PixelRect Bounds => _bounds ??= ComputeBounds();

    public bool IsEmpty => Bounds.IsEmpty;

    private PixelRect ComputeBounds()
    {
        int minX = Width, minY = Height, maxX = -1, maxY = -1;
        for (int y = 0; y < Height; y++)
        {
            ReadOnlySpan<byte> row = _coverage.AsSpan(y * Width, Width);
            for (int x = 0; x < Width; x++)
            {
                if (row[x] == 0) continue;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                maxY = y;
            }
        }
        return maxX < 0 ? PixelRect.Empty : new PixelRect(minX, minY, maxX - minX + 1, maxY - minY + 1);
    }

    /// <summary>(a * b) / 255 with rounding. Exact for 0 and 255.</summary>
    public static byte Mul(byte a, byte b) => (byte)((a * b + 127) / 255);

    /// <summary>
    /// Combines this mask (a) with a new shape (b), coverage in 0..1.
    /// Replace: b. Add: 1-(1-a)(1-b). Subtract: a(1-b). Intersect: a·b. For 0/1 masks these are union, difference and intersection.
    /// </summary>
    public SelectionMask Combine(SelectionMask other, SelectionOp op)
    {
        if (other.Width != Width || other.Height != Height)
            throw new ArgumentException("The two masks must have the same size.", nameof(other));
        if (op == SelectionOp.Replace) return other;

        var result = new byte[_coverage.Length];
        for (int i = 0; i < result.Length; i++)
        {
            byte a = _coverage[i];
            byte b = other._coverage[i];
            result[i] = op switch
            {
                SelectionOp.Add => (byte)(255 - Mul((byte)(255 - a), (byte)(255 - b))),
                SelectionOp.Subtract => Mul(a, (byte)(255 - b)),
                SelectionOp.Intersect => Mul(a, b),
                _ => throw new ArgumentOutOfRangeException(nameof(op)),
            };
        }
        return new SelectionMask(Width, Height, result);
    }

    public SelectionMask Invert()
    {
        var result = new byte[_coverage.Length];
        for (int i = 0; i < result.Length; i++) result[i] = (byte)(255 - _coverage[i]);
        return new SelectionMask(Width, Height, result);
    }

    /// <summary>
    /// Soft edge (our design): radius r pixels means a Gaussian with sigma = r / 2, approximated by three box blurs per axis.
    /// The canvas edge is replicated, so a selection that touches the border stays full there. radius &lt;= 0 returns this.
    /// </summary>
    public SelectionMask Feather(float radius)
    {
        if (radius <= 0f || IsEmpty) return this;

        float sigma = radius * 0.5f;
        int box = (int)MathF.Floor(MathF.Sqrt(4f * sigma * sigma + 1f)); // ideal width of 3 equal boxes: sqrt(12 sigma^2 / 3 + 1)
        if (box % 2 == 0) box++;
        int half = box / 2;

        var data = new float[_coverage.Length];
        for (int i = 0; i < data.Length; i++) data[i] = _coverage[i];

        var line = new float[Math.Max(Width, Height)];
        var temp = new float[line.Length];
        for (int pass = 0; pass < 3; pass++)
        {
            for (int y = 0; y < Height; y++)
            {
                Array.Copy(data, y * Width, line, 0, Width);
                BoxBlurLine(line, temp, Width, half);
                Array.Copy(temp, 0, data, y * Width, Width);
            }
            for (int x = 0; x < Width; x++)
            {
                for (int y = 0; y < Height; y++) line[y] = data[y * Width + x];
                BoxBlurLine(line, temp, Height, half);
                for (int y = 0; y < Height; y++) data[y * Width + x] = temp[y];
            }
        }

        var result = new byte[data.Length];
        for (int i = 0; i < result.Length; i++) result[i] = (byte)MathF.Round(Math.Clamp(data[i], 0f, 255f));
        return new SelectionMask(Width, Height, result);
    }

    private static void BoxBlurLine(float[] source, float[] target, int length, int half)
    {
        float sum = 0f;
        for (int j = -half; j <= half; j++) sum += source[Math.Clamp(j, 0, length - 1)];
        float inverse = 1f / (2 * half + 1);
        for (int i = 0; i < length; i++)
        {
            target[i] = sum * inverse;
            sum += source[Math.Clamp(i + half + 1, 0, length - 1)] - source[Math.Clamp(i - half, 0, length - 1)];
        }
    }

    /// <summary>A copy of the coverage inside <paramref name="rect"/> (row 0 = top). The rect must lie inside the canvas.</summary>
    public byte[] Crop(PixelRect rect)
    {
        if (rect.X < 0 || rect.Y < 0 || rect.Right > Width || rect.Bottom > Height)
            throw new ArgumentOutOfRangeException(nameof(rect), "The rectangle is outside the mask.");

        var result = new byte[rect.Width * rect.Height];
        for (int y = 0; y < rect.Height; y++)
            Array.Copy(_coverage, (rect.Y + y) * Width + rect.X, result, y * rect.Width, rect.Width);
        return result;
    }
}

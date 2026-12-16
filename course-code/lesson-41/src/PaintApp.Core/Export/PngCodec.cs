using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;

namespace PaintApp.Core.Export;

/// <summary>Row filters of PNG (filter method 0). Adaptive picks, per row, the filter with the smallest sum of |signed byte|.</summary>
public enum PngFilterMode
{
    None,
    Adaptive,
}

/// <param name="Dpi">Written as a pHYs chunk (pixels per metre = dpi / 0.0254). 0 = no pHYs chunk.</param>
/// <param name="Software">Written as a tEXt chunk with keyword "Software" (Latin-1; non-Latin-1 characters become '?'). Null/empty = no chunk.</param>
public sealed record PngOptions(
    PngFilterMode Filter = PngFilterMode.Adaptive,
    CompressionLevel Compression = CompressionLevel.Optimal,
    int Dpi = 0,
    string? Software = "PaintApp");

/// <summary>A decoded 8-bit image, always expanded to straight RGBA, row 0 = top.</summary>
public sealed record DecodedImage(int Width, int Height, byte[] Rgba, int Dpi);

public class PngFormatException(string message) : Exception(message);

/// <summary>
/// Minimal PNG writer. Output: signature, IHDR (8-bit, color type 6 = RGBA, no interlace), [pHYs], [tEXt], one IDAT, IEND.
/// The input is STRAIGHT (non-premultiplied) RGBA8, which is what PNG stores. Reference: W3C PNG Specification (Third Edition).
/// </summary>
public static class PngEncoder
{
    public static ReadOnlySpan<byte> Signature => [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    public const int MaxDimension = 1 << 20;

    public static byte[] Encode(int width, int height, ReadOnlySpan<byte> rgba, PngOptions? options = null)
    {
        options ??= new PngOptions();
        if (width <= 0 || height <= 0 || width > MaxDimension || height > MaxDimension)
            throw new ArgumentOutOfRangeException(nameof(width), "The size must be in 1.." + MaxDimension);
        long expected = (long)width * height * 4;
        if (rgba.Length != expected) throw new ArgumentException($"Expected {expected} bytes, got {rgba.Length}.", nameof(rgba));
        if (options.Dpi < 0) throw new ArgumentOutOfRangeException(nameof(options), "Dpi must be >= 0.");

        using var output = new MemoryStream();
        output.Write(Signature);

        Span<byte> header = stackalloc byte[13];
        BinaryPrimitives.WriteUInt32BigEndian(header, (uint)width);
        BinaryPrimitives.WriteUInt32BigEndian(header[4..], (uint)height);
        header[8] = 8;   // bit depth
        header[9] = 6;   // color type: truecolor + alpha
        header[10] = 0;  // compression method
        header[11] = 0;  // filter method
        header[12] = 0;  // no interlace
        WriteChunk(output, "IHDR", header);

        if (options.Dpi > 0)
        {
            uint perMetre = (uint)Math.Round(options.Dpi / 0.0254);
            Span<byte> phys = stackalloc byte[9];
            BinaryPrimitives.WriteUInt32BigEndian(phys, perMetre);
            BinaryPrimitives.WriteUInt32BigEndian(phys[4..], perMetre);
            phys[8] = 1; // unit: metre
            WriteChunk(output, "pHYs", phys);
        }

        if (!string.IsNullOrEmpty(options.Software))
        {
            byte[] text = [.. "Software"u8, 0, .. Latin1(options.Software)];
            WriteChunk(output, "tEXt", text);
        }

        WriteChunk(output, "IDAT", Compress(width, height, rgba, options));
        WriteChunk(output, "IEND", []);
        return output.ToArray();
    }

    private static byte[] Latin1(string text)
    {
        var bytes = new byte[text.Length];
        for (int i = 0; i < text.Length; i++) bytes[i] = text[i] <= 0xFF && text[i] != 0 ? (byte)text[i] : (byte)'?';
        return bytes;
    }

    private static byte[] Compress(int width, int height, ReadOnlySpan<byte> rgba, PngOptions options)
    {
        int stride = width * 4;
        using var packed = new MemoryStream();
        using (var z = new ZLibStream(packed, options.Compression, leaveOpen: true))
        {
            var candidates = new byte[5][];
            for (int f = 0; f < 5; f++) candidates[f] = new byte[stride];
            var zero = new byte[stride];

            for (int y = 0; y < height; y++)
            {
                ReadOnlySpan<byte> row = rgba.Slice(y * stride, stride);
                ReadOnlySpan<byte> up = y == 0 ? zero : rgba.Slice((y - 1) * stride, stride);

                int best = 0;
                if (options.Filter == PngFilterMode.Adaptive)
                {
                    long bestScore = long.MaxValue;
                    for (int f = 0; f < 5; f++)
                    {
                        PngFilters.Apply(f, row, up, candidates[f]);
                        long score = 0;
                        foreach (byte b in candidates[f]) score += b < 128 ? b : 256 - b;
                        if (score < bestScore) { bestScore = score; best = f; }
                    }
                }
                else
                {
                    PngFilters.Apply(0, row, up, candidates[0]);
                }

                z.WriteByte((byte)best);
                z.Write(candidates[best]);
            }
        }

        return packed.ToArray();
    }

    private static void WriteChunk(Stream output, string type, ReadOnlySpan<byte> data)
    {
        Span<byte> length = stackalloc byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(length, (uint)data.Length);
        output.Write(length);

        byte[] name = Encoding.ASCII.GetBytes(type);
        output.Write(name);
        output.Write(data);

        uint crc = Crc32.Update(Crc32.Initial, name);
        crc = Crc32.Update(crc, data);
        Span<byte> crcBytes = stackalloc byte[4];
        BinaryPrimitives.WriteUInt32BigEndian(crcBytes, Crc32.Finish(crc));
        output.Write(crcBytes);
    }
}

/// <summary>The five PNG row filters (bpp = 4 for RGBA8). a = left, b = up, c = up-left; all arithmetic is modulo 256.</summary>
public static class PngFilters
{
    private const int Bpp = 4;

    public static void Apply(int filter, ReadOnlySpan<byte> row, ReadOnlySpan<byte> up, Span<byte> output)
    {
        for (int i = 0; i < row.Length; i++)
        {
            int a = i >= Bpp ? row[i - Bpp] : 0;
            int b = up[i];
            int c = i >= Bpp ? up[i - Bpp] : 0;
            int predictor = filter switch
            {
                0 => 0,
                1 => a,
                2 => b,
                3 => (a + b) / 2,
                4 => Paeth(a, b, c),
                _ => throw new ArgumentOutOfRangeException(nameof(filter)),
            };
            output[i] = (byte)(row[i] - predictor);
        }
    }

    public static void Reverse(int filter, Span<byte> row, ReadOnlySpan<byte> up)
    {
        for (int i = 0; i < row.Length; i++)
        {
            int a = i >= Bpp ? row[i - Bpp] : 0;
            int b = up[i];
            int c = i >= Bpp ? up[i - Bpp] : 0;
            int predictor = filter switch
            {
                0 => 0,
                1 => a,
                2 => b,
                3 => (a + b) / 2,
                4 => Paeth(a, b, c),
                _ => throw new PngFormatException($"Unknown filter type {filter}."),
            };
            row[i] = (byte)(row[i] + predictor);
        }
    }

    /// <summary>The Paeth predictor: whichever of a, b, c is closest to p = a + b - c (ties: a, then b).</summary>
    public static int Paeth(int a, int b, int c)
    {
        int p = a + b - c;
        int pa = Math.Abs(p - a);
        int pb = Math.Abs(p - b);
        int pc = Math.Abs(p - c);
        if (pa <= pb && pa <= pc) return a;
        return pb <= pc ? b : c;
    }
}

/// <summary>
/// Minimal decoder: 8-bit, non-interlaced, color types 2 (RGB) and 6 (RGBA). Everything else is rejected with a clear message.
/// It exists so the encoder can be tested by a round trip and so the app can read back its own exports; it is not a general PNG reader.
/// </summary>
public static class PngDecoder
{
    public static DecodedImage Decode(ReadOnlySpan<byte> png)
    {
        if (png.Length < 8 || !png[..8].SequenceEqual(PngEncoder.Signature)) throw new PngFormatException("Not a PNG file (bad signature).");

        int pos = 8;
        int width = 0, height = 0, colorType = -1, dpi = 0;
        bool sawHeader = false, sawEnd = false;
        using var idat = new MemoryStream();

        while (pos + 12 <= png.Length && !sawEnd)
        {
            uint length = BinaryPrimitives.ReadUInt32BigEndian(png[pos..]);
            if (length > int.MaxValue || pos + 12L + length > png.Length) throw new PngFormatException("A chunk runs past the end of the file.");
            ReadOnlySpan<byte> type = png.Slice(pos + 4, 4);
            ReadOnlySpan<byte> data = png.Slice(pos + 8, (int)length);
            uint stored = BinaryPrimitives.ReadUInt32BigEndian(png[(pos + 8 + (int)length)..]);

            uint crc = Crc32.Finish(Crc32.Update(Crc32.Update(Crc32.Initial, type), data));
            if (crc != stored) throw new PngFormatException($"CRC mismatch in chunk {Encoding.ASCII.GetString(type)}.");

            switch (Encoding.ASCII.GetString(type))
            {
                case "IHDR":
                    if (data.Length != 13) throw new PngFormatException("Bad IHDR length.");
                    width = (int)BinaryPrimitives.ReadUInt32BigEndian(data);
                    height = (int)BinaryPrimitives.ReadUInt32BigEndian(data[4..]);
                    colorType = data[9];
                    if (data[8] != 8 || colorType is not (2 or 6)) throw new PngFormatException("Only 8-bit RGB/RGBA is supported.");
                    if (data[12] != 0) throw new PngFormatException("Interlaced PNG is not supported.");
                    if (width <= 0 || height <= 0 || width > PngEncoder.MaxDimension || height > PngEncoder.MaxDimension)
                        throw new PngFormatException("Bad image size.");
                    sawHeader = true;
                    break;
                case "pHYs" when data.Length == 9 && data[8] == 1:
                    dpi = (int)Math.Round(BinaryPrimitives.ReadUInt32BigEndian(data) * 0.0254);
                    break;
                case "IDAT":
                    idat.Write(data);
                    break;
                case "IEND":
                    sawEnd = true;
                    break;
            }

            pos += 12 + (int)length;
        }

        if (!sawHeader) throw new PngFormatException("IHDR is missing.");
        if (!sawEnd) throw new PngFormatException("IEND is missing.");

        int channels = colorType == 6 ? 4 : 3;
        long rawLength = (long)height * (1 + (long)width * channels);
        if (rawLength > int.MaxValue) throw new PngFormatException("The image is too large.");

        var raw = new byte[rawLength];
        idat.Position = 0;
        try
        {
            using var z = new ZLibStream(idat, CompressionMode.Decompress);
            z.ReadExactly(raw);
        }
        catch (Exception e) when (e is InvalidDataException or EndOfStreamException)
        {
            throw new PngFormatException("The pixel data is damaged: " + e.Message);
        }

        // Unfilter into RGBA rows (RGB gets alpha 255). The filters work on the stored channel count, so reuse them via a 4-channel copy for RGBA
        // and a small local loop for RGB.
        var rgba = new byte[checked(width * height * 4)];
        int stride = width * channels;
        var previous = new byte[stride];
        var line = new byte[stride];
        for (int y = 0; y < height; y++)
        {
            int filter = raw[y * (stride + 1)];
            Array.Copy(raw, y * (stride + 1) + 1, line, 0, stride);
            if (channels == 4) PngFilters.Reverse(filter, line, previous);
            else UnfilterRgb(filter, line, previous);

            for (int x = 0; x < width; x++)
            {
                int d = (y * width + x) * 4;
                rgba[d] = line[x * channels];
                rgba[d + 1] = line[x * channels + 1];
                rgba[d + 2] = line[x * channels + 2];
                rgba[d + 3] = channels == 4 ? line[x * channels + 3] : (byte)255;
            }

            (previous, line) = (line, previous);
        }

        return new DecodedImage(width, height, rgba, dpi);
    }

    private static void UnfilterRgb(int filter, Span<byte> row, ReadOnlySpan<byte> up)
    {
        for (int i = 0; i < row.Length; i++)
        {
            int a = i >= 3 ? row[i - 3] : 0;
            int b = up[i];
            int c = i >= 3 ? up[i - 3] : 0;
            int predictor = filter switch
            {
                0 => 0,
                1 => a,
                2 => b,
                3 => (a + b) / 2,
                4 => PngFilters.Paeth(a, b, c),
                _ => throw new PngFormatException($"Unknown filter type {filter}."),
            };
            row[i] = (byte)(row[i] + predictor);
        }
    }
}

using System.Buffers.Binary;
using System.IO.Compression;
using System.Numerics;
using System.Text;
using PaintApp.Core.Export;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Infinite;

public sealed class SheetFormatException(string message) : Exception(message);

/// <summary>What a sheet file holds: the pixels, the optional frame and the view the user left it in.</summary>
public sealed record SheetData(InfiniteSurface Surface, PixelRect? Frame, float Zoom, Vector2 Offset);

/// <summary>
/// Lesson 36b: the <c>.paintsheet</c> file of an <see cref="InfiniteSurface"/>. Our format (not Photoshop's, not <c>.paintdoc</c>).
/// All numbers are little-endian (<see cref="BinaryWriter"/> always is).
///
///   offset  size  field
///   0       4     magic "PSHT"
///   4       2     version (1)               6   2   reserved (0)
///   8       4     tile size                 12  1   has frame (0/1)
///   13      16    frame x, y, width, height (zeros when there is none)
///   29      12    view: zoom, offset x, offset y (float32)
///   41      4     tile count N
///   45      …     N × tile: i32 tx, i32 ty, u32 packed length, u32 CRC-32 of the RAW tile bytes, packed bytes (Deflate)
///   end-4   4     CRC-32 of every byte before it
///
/// Only ALLOCATED tiles are written, in row order, so the file grows with the paint, not with the distance (this is debt 153 of lesson 35,
/// solved for the infinite sheet). Two checksums on purpose: the trailer finds any damage cheaply and before anything is decoded; the per-tile
/// CRC finds a tile that decompresses to the wrong bytes (a bug in a writer that still produced a valid trailer).
/// The reader never trusts a count or a length: each is checked against the bytes that are really left, and every failure is a
/// <see cref="SheetFormatException"/> — never an out-of-memory, an index error or a partly loaded sheet.
/// </summary>
public static class SheetFile
{
    public const ushort CurrentVersion = 1;

    public const string Extension = ".paintsheet";

    private const int HeaderSize = 45;
    private const int TileHeaderSize = 16;
    private static ReadOnlySpan<byte> Magic => "PSHT"u8;

    public static byte[] Write(InfiniteSurface surface, PixelRect? frame, Camera camera)
    {
        using var stream = new MemoryStream();
        using (var w = new BinaryWriter(stream, Encoding.UTF8, leaveOpen: true))
        {
            w.Write(Magic);
            w.Write(CurrentVersion);
            w.Write((ushort)0);
            w.Write(surface.TileSize);
            w.Write(frame.HasValue);
            PixelRect f = frame ?? default;
            w.Write(f.X);
            w.Write(f.Y);
            w.Write(f.Width);
            w.Write(f.Height);
            w.Write(camera.Zoom);
            w.Write(camera.Offset.X);
            w.Write(camera.Offset.Y);

            List<PixelRect> tiles = [.. surface.AllocatedTileRects()];
            w.Write((uint)tiles.Count);
            foreach (PixelRect rect in tiles)
            {
                byte[] raw = surface.ReadPixels(rect);
                byte[] packed = Pack(raw);
                w.Write(rect.X / surface.TileSize);          // exact: a tile's X is a multiple of the tile size
                w.Write(rect.Y / surface.TileSize);
                w.Write((uint)packed.Length);
                w.Write(Crc32.Compute(raw));
                w.Write(packed);
            }
        }

        uint trailer = Crc32.Compute(stream.GetBuffer().AsSpan(0, (int)stream.Length));
        stream.Write(BitConverter.GetBytes(BitConverter.IsLittleEndian ? trailer : BinaryPrimitives.ReverseEndianness(trailer)));
        return stream.ToArray();
    }

    public static byte[] Write(InfiniteCanvas canvas) => Write(canvas.Surface, canvas.Frame, canvas.Camera);

    public static SheetData Read(byte[] bytes)
    {
        if (bytes.Length < HeaderSize + 4) throw new SheetFormatException("The file is too short to be a sheet.");
        if (!bytes.AsSpan(0, 4).SequenceEqual(Magic)) throw new SheetFormatException("This is not a .paintsheet file (wrong signature).");
        ushort version = BinaryPrimitives.ReadUInt16LittleEndian(bytes.AsSpan(4, 2));
        if (version > CurrentVersion) throw new SheetFormatException($"The file is version {version}; this program reads up to {CurrentVersion}. It was made by a newer program.");
        if (version == 0) throw new SheetFormatException("Version 0 does not exist.");

        uint stored = BinaryPrimitives.ReadUInt32LittleEndian(bytes.AsSpan(bytes.Length - 4, 4));
        if (Crc32.Compute(bytes.AsSpan(0, bytes.Length - 4)) != stored) throw new SheetFormatException("The checksum does not match: the file is damaged.");

        try
        {
            return Parse(bytes);
        }
        catch (Exception ex) when (ex is EndOfStreamException or InvalidDataException or ArgumentException or OverflowException or IOException)
        {
            throw new SheetFormatException("The file is damaged: " + ex.Message);
        }
    }

    private static SheetData Parse(byte[] bytes)
    {
        using var stream = new MemoryStream(bytes, 0, bytes.Length - 4, writable: false);
        using var r = new BinaryReader(stream, Encoding.UTF8, leaveOpen: true);
        stream.Position = 8;
        int tileSize = r.ReadInt32();
        if (tileSize < 16 || tileSize > 1024 || !BitOperations.IsPow2(tileSize)) throw new SheetFormatException($"Tile size {tileSize} is not allowed.");

        bool hasFrame = r.ReadByte() switch { 0 => false, 1 => true, _ => throw new SheetFormatException("The frame flag must be 0 or 1.") };
        var frame = new PixelRect(r.ReadInt32(), r.ReadInt32(), r.ReadInt32(), r.ReadInt32());
        if (hasFrame && (frame.IsEmpty || frame.Intersect(InfiniteSurface.Limits) != frame)) throw new SheetFormatException($"The frame {frame} is empty or outside the limits.");

        float zoom = r.ReadSingle();
        var offset = new Vector2(r.ReadSingle(), r.ReadSingle());
        if (!float.IsFinite(zoom) || zoom < Camera.MinZoom || zoom > Camera.MaxZoom || !float.IsFinite(offset.X) || !float.IsFinite(offset.Y))
            throw new SheetFormatException("The saved view is not a valid camera.");

        uint count = r.ReadUInt32();
        long remaining = stream.Length - stream.Position;
        if (count > remaining / TileHeaderSize) throw new SheetFormatException($"The file claims {count} tiles but has room for at most {remaining / TileHeaderSize}.");

        var surface = new InfiniteSurface(tileSize);
        int tileBytes = tileSize * tileSize * 4;
        var seen = new HashSet<(int, int)>();
        long limitTiles = InfiniteSurface.MaxCoordinate / tileSize;
        for (uint i = 0; i < count; i++)
        {
            int tx = r.ReadInt32();
            int ty = r.ReadInt32();
            uint packedLength = r.ReadUInt32();
            uint crc = r.ReadUInt32();
            if (tx < -limitTiles || tx >= limitTiles || ty < -limitTiles || ty >= limitTiles) throw new SheetFormatException($"Tile ({tx}, {ty}) lies outside the limits.");
            if (!seen.Add((tx, ty))) throw new SheetFormatException($"Tile ({tx}, {ty}) appears twice.");
            if (packedLength > stream.Length - stream.Position || packedLength > tileBytes + 1024) throw new SheetFormatException($"Tile ({tx}, {ty}) has an impossible packed length {packedLength}.");

            byte[] raw = Unpack(r.ReadBytes((int)packedLength), tileBytes, tx, ty);
            if (Crc32.Compute(raw) != crc) throw new SheetFormatException($"Tile ({tx}, {ty}) does not match its checksum.");
            surface.WritePixels(new PixelRect(tx * tileSize, ty * tileSize, tileSize, tileSize), raw);
        }

        if (stream.Position != stream.Length) throw new SheetFormatException($"{stream.Length - stream.Position} unexpected bytes after the last tile.");
        return new SheetData(surface, hasFrame ? frame : null, zoom, offset);
    }

    private static byte[] Pack(byte[] raw)
    {
        using var output = new MemoryStream();
        using (var deflate = new DeflateStream(output, CompressionLevel.Fastest, leaveOpen: true)) deflate.Write(raw);
        return output.ToArray();
    }

    /// <summary>Decompresses to EXACTLY <paramref name="expected"/> bytes: a stream that is shorter or longer is a format error (this also bounds memory against a compression bomb).</summary>
    private static byte[] Unpack(byte[] packed, int expected, int tx, int ty)
    {
        using var input = new MemoryStream(packed);
        using var deflate = new DeflateStream(input, CompressionMode.Decompress);
        var raw = new byte[expected];
        try { deflate.ReadExactly(raw); }
        catch (EndOfStreamException) { throw new SheetFormatException($"Tile ({tx}, {ty}) is shorter than a tile."); }
        if (deflate.ReadByte() != -1) throw new SheetFormatException($"Tile ({tx}, {ty}) is longer than a tile.");
        return raw;
    }

    public static SheetData Open(string path) => Read(File.ReadAllBytes(path));

    /// <summary>Writes to <c>path + ".tmp"</c> and then replaces <paramref name="path"/>, so a crash while saving never leaves half a file.</summary>
    public static void Save(InfiniteCanvas canvas, string path)
    {
        byte[] bytes = Write(canvas);
        string temporary = path + ".tmp";
        File.WriteAllBytes(temporary, bytes);
        File.Move(temporary, path, overwrite: true);
    }
}

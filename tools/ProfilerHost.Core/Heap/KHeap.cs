using System.Buffers.Binary;
using System.Runtime.InteropServices;
using System.Text;

namespace ProfilerHost.Core.Heap;

// The *.kheap format, byte for byte, is documented in docs/profiler/HEAP_SNAPSHOT.md. Little-endian only.

public enum KSection : uint
{
    Strings = 1, Types = 2, Fields = 3, Address = 4, TypeId = 5, Size = 6, FirstEdge = 7, Edges = 8,
    Generation = 9, Flags = 10, Roots = 11, ValueOffset = 12, Values = 13,
    /// <summary>Optional: per type a string id of its '\n'-joined base type names (WPF rules need them).</summary>
    BaseTypes = 14,
}

[Flags]
public enum KFileFlags : uint { None = 0, Partial = 1, TypesOnly = 2, ValuesTruncated = 4, GarbageComputed = 8 }

[Flags]
public enum KObjectFlags : byte { None = 0, Garbage = 1, Finalizable = 2, SizeClamped = 4 }

[Flags]
public enum KTypeFlags : uint { None = 0, ValueType = 1, Array = 2, String = 4, Finalizable = 8 }

public enum KFieldKind : byte { Reference = 0, Boolean = 1, Char = 2, Signed = 3, Unsigned = 4, Single = 5, Double = 6, Other = 7 }

public enum KRootKind : byte { Static = 1, ThreadStatic = 2, Stack = 3, StrongHandle = 4, PinnedHandle = 5, Finalizer = 6, Other = 7 }

/// <summary>Generation codes of the object table.</summary>
public static class KGen
{
    public const byte Gen0 = 0, Gen1 = 1, Gen2 = 2, Loh = 3, Poh = 4, Frozen = 5, Unknown = 6;
    public const int Count = 7;
}

[StructLayout(LayoutKind.Sequential, Pack = 4)]
public struct KType
{
    public uint NameId, ModuleId, ElementNameId, Flags, FirstField, FieldCount;
}

[StructLayout(LayoutKind.Sequential, Pack = 4)]
public struct KField
{
    public uint NameId, TypeNameId, Kind;
}

[StructLayout(LayoutKind.Sequential, Pack = 4)]
public struct KRoot
{
    public uint Object;
    public byte Kind, Reserved0;
    public ushort Reserved1;
    public uint ThreadId, DescriptionId;
}

public static class KHeapFormat
{
    public const uint Version = 1;
    public const int HeaderBytes = 64;
    public const int DirectoryEntryBytes = 32;
    public const int MaxSections = 16;
    public const uint NullIndex = uint.MaxValue;
    public const uint NoValue = uint.MaxValue;
    public static ReadOnlySpan<byte> Magic => "KHEAP\0\0\0"u8;
    internal const int DataStart = HeaderBytes + MaxSections * DirectoryEntryBytes;
}

/// <summary>CRC-32 (IEEE), slicing-by-8. Incremental: pass the previous result back in.</summary>
public static class Crc32
{
    private static readonly uint[] Table = Build();

    private static uint[] Build()
    {
        var t = new uint[8 * 256];
        for (uint i = 0; i < 256; i++)
        {
            var c = i;
            for (var k = 0; k < 8; k++) c = (c & 1) != 0 ? 0xEDB88320u ^ (c >> 1) : c >> 1;
            t[i] = c;
        }
        for (var i = 0; i < 256; i++)
            for (var s = 1; s < 8; s++)
                t[s * 256 + i] = (t[(s - 1) * 256 + i] >> 8) ^ t[t[(s - 1) * 256 + i] & 255];
        return t;
    }

    public static uint Append(uint crc, ReadOnlySpan<byte> data)
    {
        var t = Table;
        var c = ~crc;
        while (data.Length >= 8)
        {
            var a = BinaryPrimitives.ReadUInt32LittleEndian(data) ^ c;
            var b = BinaryPrimitives.ReadUInt32LittleEndian(data[4..]);
            c = t[7 * 256 + (a & 255)] ^ t[6 * 256 + ((a >> 8) & 255)] ^ t[5 * 256 + ((a >> 16) & 255)] ^ t[4 * 256 + (a >> 24)]
              ^ t[3 * 256 + (b & 255)] ^ t[2 * 256 + ((b >> 8) & 255)] ^ t[256 + ((b >> 16) & 255)] ^ t[b >> 24];
            data = data[8..];
        }
        foreach (var x in data) c = t[(c ^ x) & 255] ^ (c >> 8);
        return ~c;
    }
}

/// <summary>Deduplicating string table; id 0 is the empty string.</summary>
public sealed class KStrings
{
    private readonly Dictionary<string, uint> _ids = new(StringComparer.Ordinal) { [""] = 0 };
    private readonly List<string> _values = [""];

    public uint Add(string? value)
    {
        value ??= "";
        if (value.Length > 2000) value = value[..2000];
        if (_ids.TryGetValue(value, out var id)) return id;
        id = (uint)_values.Count;
        _values.Add(value);
        _ids[value] = id;
        return id;
    }

    internal byte[] Serialize()
    {
        var total = _values.Sum(Encoding.UTF8.GetByteCount);
        var bytes = new byte[4 + 4 * (_values.Count + 1) + total];
        BinaryPrimitives.WriteUInt32LittleEndian(bytes, (uint)_values.Count);
        var at = 4 + 4 * (_values.Count + 1);
        var start = at;
        for (var i = 0; i < _values.Count; i++)
        {
            BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(4 + 4 * i), (uint)(at - start));
            at += Encoding.UTF8.GetBytes(_values[i], bytes.AsSpan(at));
        }
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(4 + 4 * _values.Count), (uint)(at - start));
        return bytes;
    }
}

/// <summary>Streams sections into `path.tmp`; <see cref="Complete"/> writes header + directory and renames.</summary>
public sealed class KHeapWriter : IDisposable
{
    private readonly string _path, _temp;
    private readonly FileStream _file;
    private readonly List<(KSection Id, long Offset, long Length, uint Crc)> _sections = [];
    private KSection _open;
    private long _start;
    private uint _crc;
    private bool _completed;

    public KHeapWriter(string path)
    {
        if (!BitConverter.IsLittleEndian) throw new PlatformNotSupportedException("kheap files are little-endian.");
        _path = path;
        _temp = path + ".tmp";
        _file = new FileStream(_temp, FileMode.Create, FileAccess.ReadWrite, FileShare.None, 1 << 16);
        _file.SetLength(KHeapFormat.DataStart);
        _file.Position = KHeapFormat.DataStart;
    }

    public void Begin(KSection id)
    {
        if (_open != 0) throw new InvalidOperationException("A section is already open.");
        Span<byte> pad = stackalloc byte[8];
        pad.Clear();
        _file.Write(pad[..(int)((8 - _file.Position % 8) % 8)]);
        _open = id;
        _start = _file.Position;
        _crc = 0;
    }

    public void Append(ReadOnlySpan<byte> data)
    {
        _crc = Crc32.Append(_crc, data);
        _file.Write(data);
    }

    public void Append<T>(ReadOnlySpan<T> data) where T : unmanaged => Append(MemoryMarshal.AsBytes(data));

    public void End()
    {
        _sections.Add((_open, _start, _file.Position - _start, _crc));
        _open = 0;
    }

    public void Section<T>(KSection id, ReadOnlySpan<T> data) where T : unmanaged
    {
        Begin(id);
        Append(data);
        End();
    }

    /// <summary>Reads back a finished uint32 section (the edges, for the reachability pass).</summary>
    public uint[] ReadBack(KSection id)
    {
        var s = _sections.Single(x => x.Id == id);
        var values = new uint[s.Length / 4];
        var at = _file.Position;
        _file.Position = s.Offset;
        _file.ReadExactly(MemoryMarshal.AsBytes(values.AsSpan()));
        _file.Position = at;
        return values;
    }

    public void Complete(KFileFlags flags, long objects, long edges, int types, int roots)
    {
        var directory = new byte[KHeapFormat.MaxSections * KHeapFormat.DirectoryEntryBytes];
        for (var i = 0; i < _sections.Count; i++)
        {
            var e = directory.AsSpan(i * KHeapFormat.DirectoryEntryBytes);
            BinaryPrimitives.WriteUInt32LittleEndian(e, (uint)_sections[i].Id);
            BinaryPrimitives.WriteInt64LittleEndian(e[8..], _sections[i].Offset);
            BinaryPrimitives.WriteInt64LittleEndian(e[16..], _sections[i].Length);
            BinaryPrimitives.WriteUInt32LittleEndian(e[24..], _sections[i].Crc);
        }
        var header = new byte[KHeapFormat.HeaderBytes];
        KHeapFormat.Magic.CopyTo(header);
        var h = header.AsSpan();
        BinaryPrimitives.WriteUInt32LittleEndian(h[8..], KHeapFormat.Version);
        BinaryPrimitives.WriteUInt32LittleEndian(h[12..], KHeapFormat.HeaderBytes);
        BinaryPrimitives.WriteUInt32LittleEndian(h[16..], (uint)_sections.Count);
        BinaryPrimitives.WriteUInt32LittleEndian(h[20..], (uint)flags);
        BinaryPrimitives.WriteInt64LittleEndian(h[24..], objects);
        BinaryPrimitives.WriteInt64LittleEndian(h[32..], edges);
        BinaryPrimitives.WriteInt32LittleEndian(h[40..], types);
        BinaryPrimitives.WriteInt32LittleEndian(h[44..], roots);
        BinaryPrimitives.WriteUInt32LittleEndian(h[56..], Crc32.Append(0, directory));
        BinaryPrimitives.WriteUInt32LittleEndian(h[60..], Crc32.Append(0, h[..60]));
        _file.Position = 0;
        _file.Write(header);
        _file.Write(directory);
        _file.Dispose();
        File.Move(_temp, _path, overwrite: true);
        _completed = true;
    }

    public void Dispose()
    {
        if (_completed) return;
        _file.Dispose();
        try { File.Delete(_temp); }
        catch (IOException) { /* leftover temp file: removed with the snapshot folder */ }
    }
}

public sealed class KHeapException(string message) : Exception(message);

/// <summary>Reads sections on demand; columns are plain arrays so graph algorithms can index them directly.</summary>
public sealed class KHeapReader : IDisposable
{
    private readonly FileStream _file;
    private readonly Dictionary<KSection, (long Offset, long Length, uint Crc)> _sections = [];
    private string[]? _strings;

    public KFileFlags Flags { get; }
    public int ObjectCount { get; }
    public long EdgeCount { get; }
    public int TypeCount { get; }
    public int RootCount { get; }

    private KHeapReader(FileStream file)
    {
        _file = file;
        var header = new byte[KHeapFormat.HeaderBytes];
        if (file.ReadAtLeast(header, header.Length, false) < header.Length || !header.AsSpan(0, 8).SequenceEqual(KHeapFormat.Magic))
            throw new KHeapException("This file is not a Kekenik heap snapshot.");
        var h = header.AsSpan();
        var version = BinaryPrimitives.ReadUInt32LittleEndian(h[8..]);
        if (version != KHeapFormat.Version)
            throw new KHeapException($"This snapshot uses format version {version}; this profiler reads version {KHeapFormat.Version}.");
        if (BinaryPrimitives.ReadUInt32LittleEndian(h[60..]) != Crc32.Append(0, h[..60])) throw Corrupt("header");
        var directory = new byte[KHeapFormat.MaxSections * KHeapFormat.DirectoryEntryBytes];
        if (file.ReadAtLeast(directory, directory.Length, false) < directory.Length
            || BinaryPrimitives.ReadUInt32LittleEndian(h[56..]) != Crc32.Append(0, directory)) throw Corrupt("section directory");
        var count = BinaryPrimitives.ReadInt32LittleEndian(h[16..]);
        if (count is < 0 or > KHeapFormat.MaxSections) throw Corrupt("section count");
        for (var i = 0; i < count; i++)
        {
            var e = directory.AsSpan(i * KHeapFormat.DirectoryEntryBytes);
            var offset = BinaryPrimitives.ReadInt64LittleEndian(e[8..]);
            var length = BinaryPrimitives.ReadInt64LittleEndian(e[16..]);
            if (offset < KHeapFormat.DataStart || length < 0 || offset > file.Length - length) throw Corrupt("truncated file");
            _sections[(KSection)BinaryPrimitives.ReadUInt32LittleEndian(e)] = (offset, length, BinaryPrimitives.ReadUInt32LittleEndian(e[24..]));
        }
        Flags = (KFileFlags)BinaryPrimitives.ReadUInt32LittleEndian(h[20..]);
        ObjectCount = checked((int)BinaryPrimitives.ReadInt64LittleEndian(h[24..]));
        EdgeCount = BinaryPrimitives.ReadInt64LittleEndian(h[32..]);
        TypeCount = BinaryPrimitives.ReadInt32LittleEndian(h[40..]);
        RootCount = BinaryPrimitives.ReadInt32LittleEndian(h[44..]);
    }

    private static KHeapException Corrupt(string what) => new($"The snapshot file is damaged ({what}).");

    public static KHeapReader Open(string path)
    {
        var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete, 1);
        try { return new KHeapReader(file); }
        catch { file.Dispose(); throw; }
    }

    /// <summary>A whole section as an array, checksum verified. An absent section is an empty array.</summary>
    public T[] Column<T>(KSection id) where T : unmanaged
    {
        if (!_sections.TryGetValue(id, out var s)) return [];
        var values = new T[s.Length / Marshal.SizeOf<T>()];
        var bytes = MemoryMarshal.AsBytes(values.AsSpan());
        ReadAt(s.Offset, bytes);
        if (Crc32.Append(0, bytes) != s.Crc) throw Corrupt($"checksum of {id}");
        return values;
    }

    /// <summary>Checks every section without keeping it in memory.</summary>
    public void Verify()
    {
        var buffer = new byte[1 << 16];
        foreach (var (id, s) in _sections)
        {
            uint crc = 0;
            for (long done = 0; done < s.Length;)
            {
                var n = (int)Math.Min(buffer.Length, s.Length - done);
                ReadAt(s.Offset + done, buffer.AsSpan(0, n));
                crc = Crc32.Append(crc, buffer.AsSpan(0, n));
                done += n;
            }
            if (crc != s.Crc) throw Corrupt($"checksum of {id}");
        }
    }

    private void ReadAt(long offset, Span<byte> into)
    {
        while (into.Length > 0)
        {
            var n = RandomAccess.Read(_file.SafeFileHandle, into, offset);
            if (n <= 0) throw Corrupt("truncated file");
            offset += n;
            into = into[n..];
        }
    }

    public string[] Strings
    {
        get
        {
            if (_strings is not null) return _strings;
            var bytes = Column<byte>(KSection.Strings);
            var count = BinaryPrimitives.ReadInt32LittleEndian(bytes);
            var start = 4 + 4 * (count + 1);
            var result = new string[count];
            for (var i = 0; i < count; i++)
            {
                var from = BinaryPrimitives.ReadInt32LittleEndian(bytes.AsSpan(4 + 4 * i));
                var to = BinaryPrimitives.ReadInt32LittleEndian(bytes.AsSpan(8 + 4 * i));
                result[i] = Encoding.UTF8.GetString(bytes, start + from, to - from);
            }
            return _strings = result;
        }
    }

    /// <summary>One value record (not checksummed here; <see cref="Verify"/> does that).</summary>
    public ValueRecord? Value(uint offset)
    {
        if (offset == KHeapFormat.NoValue || !_sections.TryGetValue(KSection.Values, out var s) || offset + (long)ValueRecord.HeaderBytes > s.Length) return null;
        Span<byte> head = stackalloc byte[ValueRecord.HeaderBytes];
        ReadAt(s.Offset + offset, head);
        var length = BinaryPrimitives.ReadUInt32LittleEndian(head);
        var bytes = BinaryPrimitives.ReadUInt16LittleEndian(head[4..]);
        if (offset + (long)ValueRecord.HeaderBytes + bytes > s.Length) throw Corrupt("value record");
        var payload = new byte[bytes];
        ReadAt(s.Offset + offset + ValueRecord.HeaderBytes, payload);
        return new ValueRecord(length, payload);
    }

    public void Dispose() => _file.Dispose();
}

/// <summary>`u32 length, u16 payloadBytes, payload`. Strings: `u64 contentHash` + UTF-8 preview. Else: 8-byte slots.</summary>
public sealed record ValueRecord(uint Length, byte[] Payload)
{
    public const int HeaderBytes = 6;
    public ulong Hash => Payload.Length >= 8 ? BinaryPrimitives.ReadUInt64LittleEndian(Payload) : 0;
    public string Text => Payload.Length >= 8 ? Encoding.UTF8.GetString(Payload, 8, Payload.Length - 8) : "";
    public int SlotCount => Payload.Length / 8;
    public ulong Slot(int i) => BinaryPrimitives.ReadUInt64LittleEndian(Payload.AsSpan(i * 8));
}

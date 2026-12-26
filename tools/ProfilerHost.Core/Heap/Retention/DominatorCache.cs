using System.Buffers.Binary;
using System.Runtime.InteropServices;

namespace ProfilerHost.Core.Heap.Retention;

/// <summary>
/// `heap.kdom` next to `heap.kheap`: header {"KDOM", u32 version, i32 N, u32 headerCrcOfTheKheap, u32 payloadCrc},
/// then i32 idom[N], u64 retained[N]. Anything that does not match is ignored and rebuilt.
/// </summary>
public static class DominatorCache
{
    private const uint Version = 1;
    private const int HeaderBytes = 20;

    public static string PathFor(string kheap) => Path.ChangeExtension(kheap, ".kdom");

    private static uint SourceStamp(string kheap)
    {
        using var file = new FileStream(kheap, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete);
        var header = new byte[KHeapFormat.HeaderBytes];
        file.ReadExactly(header);
        return BinaryPrimitives.ReadUInt32LittleEndian(header.AsSpan(60));
    }

    public static DominatorTree? TryLoad(string kheap, int objects)
    {
        var path = PathFor(kheap);
        try
        {
            if (!File.Exists(path)) return null;
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read | FileShare.Delete);
            if (file.Length != HeaderBytes + objects * 12L) return null;
            var header = new byte[HeaderBytes];
            file.ReadExactly(header);
            var h = header.AsSpan();
            if (!h[..4].SequenceEqual("KDOM"u8) || BinaryPrimitives.ReadUInt32LittleEndian(h[4..]) != Version
                || BinaryPrimitives.ReadInt32LittleEndian(h[8..]) != objects
                || BinaryPrimitives.ReadUInt32LittleEndian(h[12..]) != SourceStamp(kheap)) return null;
            var idom = new int[objects];
            var retained = new ulong[objects];
            file.ReadExactly(MemoryMarshal.AsBytes(idom.AsSpan()));
            file.ReadExactly(MemoryMarshal.AsBytes(retained.AsSpan()));
            var crc = Crc32.Append(Crc32.Append(0, MemoryMarshal.AsBytes(idom.AsSpan())), MemoryMarshal.AsBytes(retained.AsSpan()));
            return crc == BinaryPrimitives.ReadUInt32LittleEndian(h[16..]) ? new DominatorTree(idom, retained) : null;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>Best effort: a full disk only means the tree is computed again next time.</summary>
    public static void Save(string kheap, DominatorTree tree)
    {
        var path = PathFor(kheap);
        var temp = path + ".tmp";
        try
        {
            var header = new byte[HeaderBytes];
            "KDOM"u8.CopyTo(header);
            var h = header.AsSpan();
            var idom = MemoryMarshal.AsBytes(tree.Idom.AsSpan());
            var retained = MemoryMarshal.AsBytes(tree.Retained.AsSpan());
            BinaryPrimitives.WriteUInt32LittleEndian(h[4..], Version);
            BinaryPrimitives.WriteInt32LittleEndian(h[8..], tree.Idom.Length);
            BinaryPrimitives.WriteUInt32LittleEndian(h[12..], SourceStamp(kheap));
            BinaryPrimitives.WriteUInt32LittleEndian(h[16..], Crc32.Append(Crc32.Append(0, idom), retained));
            using (var file = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
            {
                file.Write(header);
                file.Write(idom);
                file.Write(retained);
            }
            File.Move(temp, path, overwrite: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            try { File.Delete(temp); }
            catch (Exception x) when (x is IOException or UnauthorizedAccessException) { /* removed with the snapshot */ }
        }
    }
}

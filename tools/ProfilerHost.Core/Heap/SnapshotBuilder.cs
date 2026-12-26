using System.Buffers.Binary;
using System.Runtime.InteropServices;
using System.Text;

namespace ProfilerHost.Core.Heap;

public sealed record BuildOptions
{
    public int MaxObjects { get; init; } = 5_000_000;
    public long MaxFileBytes { get; init; } = 600L * 1024 * 1024;
    public long MaxEdges { get; init; } = 60_000_000;
    public long MaxValueBytes { get; init; } = 128L * 1024 * 1024;
    /// <summary>Counts and sizes only: no edges, values or reachability.</summary>
    public bool TypesOnly { get; init; }
    public bool IncludeValues { get; init; } = true;
    public bool DetectGarbage { get; init; } = true;
}

public sealed record BuildResult(
    int Objects, long Edges, int Types, int Roots, long TotalBytes, long[] BytesByGeneration, long? ReachableBytes,
    int? GarbageObjects, long? GarbageBytes, bool Partial, string? PartialReason, int Unreadable, bool ValuesTruncated, long FileBytes);

/// <summary>Capture → `.kheap`. Only compact columns are held in memory; edges and values are streamed to disk.</summary>
public static class SnapshotBuilder
{
    public static BuildResult Build(IHeapCapture capture, string path, BuildOptions options, Action<string, int, int>? progress, CancellationToken ct)
    {
        var reasons = new List<string>();
        // ~40 bytes per object in the file is a lower bound including a few edges.
        var maxObjects = (int)Math.Min(options.MaxObjects, Math.Max(1, options.MaxFileBytes / 40));
        var addresses = new List<ulong>(1 << 16);
        var typeIds = new List<uint>(1 << 16);
        var sizes = new List<uint>(1 << 16);
        var generations = new List<byte>(1 << 16);
        var flags = new List<byte>(1 << 16);
        long total = 0;
        var byGeneration = new long[KGen.Count];

        progress?.Invoke("objects", 0, 0);
        ulong previous = 0;
        foreach (var o in capture.Objects())
        {
            if (addresses.Count >= maxObjects)
            {
                reasons.Add($"Stopped at the limit of {maxObjects} objects.");
                break;
            }
            if (o.Address <= previous) continue; // the index below needs strictly ascending addresses
            previous = o.Address;
            addresses.Add(o.Address);
            typeIds.Add((uint)o.TypeId);
            sizes.Add((uint)Math.Min(o.Size, uint.MaxValue));
            generations.Add(o.Generation);
            var f = (capture.Types[o.TypeId].Flags & KTypeFlags.Finalizable) != 0 ? KObjectFlags.Finalizable : KObjectFlags.None;
            if (o.Size > uint.MaxValue) f |= KObjectFlags.SizeClamped;
            flags.Add((byte)f);
            total += (long)o.Size;
            byGeneration[Math.Min(o.Generation, KGen.Unknown)] += (long)o.Size;
            if ((addresses.Count & 0xFFFF) == 0)
            {
                ct.ThrowIfCancellationRequested();
                progress?.Invoke("objects", 0, addresses.Count);
            }
        }
        var n = addresses.Count;

        uint IndexOf(ulong address)
        {
            var i = CollectionsMarshal.AsSpan(addresses).BinarySearch(address);
            return i < 0 ? KHeapFormat.NullIndex : (uint)i;
        }

        var strings = new KStrings();
        using var writer = new KHeapWriter(path);
        var firstEdge = new uint[n + 1];
        long edges = 0;
        var valuesTruncated = false;

        if (!options.TypesOnly)
        {
            var fileBudget = options.MaxFileBytes - n * 26L;
            var withValues = options.IncludeValues;
            var valueOffsets = new uint[withValues ? n : 0];
            Array.Fill(valueOffsets, KHeapFormat.NoValue);
            using var values = new FileStream(path + ".values.tmp", FileMode.Create, FileAccess.ReadWrite, FileShare.None, 1 << 16, FileOptions.DeleteOnClose);
            var references = new List<ulong>();
            var batch = new uint[4096];
            var batched = 0;
            var value = new ValueBuffer();
            var record = new byte[ValueRecord.HeaderBytes + 8 + Math.Max(ValueBuffer.MaxTextChars * 3, ValueBuffer.MaxFields * 8)];
            var edgesFull = false;

            writer.Begin(KSection.Edges);
            for (var i = 0; i < n; i++)
            {
                if ((i & 0x3FFF) == 0)
                {
                    ct.ThrowIfCancellationRequested();
                    progress?.Invoke("references", (int)(100L * i / n), n);
                }
                firstEdge[i] = (uint)edges;
                var o = new HeapObject(addresses[i], (int)typeIds[i], sizes[i], generations[i]);
                if (!edgesFull)
                {
                    references.Clear();
                    capture.References(o, references);
                    foreach (var address in references)
                    {
                        var target = IndexOf(address);
                        if (target == KHeapFormat.NullIndex) continue;
                        if (edges >= options.MaxEdges || edges * 4 >= fileBudget)
                        {
                            edgesFull = true;
                            reasons.Add($"Stopped recording references at {edges} (size limit).");
                            break;
                        }
                        batch[batched++] = target;
                        edges++;
                        if (batched == batch.Length)
                        {
                            writer.Append<uint>(batch);
                            batched = 0;
                        }
                    }
                }

                if (!withValues || valuesTruncated) continue;
                value.Clear();
                if (!capture.Value(o, value)) continue;
                var length = Encode(capture.Types[o.TypeId], value, record, IndexOf);
                if (values.Length + length > Math.Min(options.MaxValueBytes, fileBudget - edges * 4))
                {
                    valuesTruncated = true; // previews only: the statistics stay complete
                    continue;
                }
                valueOffsets[i] = (uint)values.Length;
                values.Write(record, 0, length);
            }
            firstEdge[n] = (uint)edges;
            writer.Append<uint>(batch.AsSpan(0, batched));
            writer.End();

            if (withValues)
            {
                writer.Section<uint>(KSection.ValueOffset, valueOffsets);
                writer.Begin(KSection.Values);
                values.Position = 0;
                var copy = new byte[1 << 16];
                int read;
                while ((read = values.Read(copy)) > 0) writer.Append(copy.AsSpan(0, read));
                writer.End();
            }
        }

        progress?.Invoke("roots", 0, n);
        var roots = new List<KRoot>();
        var seen = new HashSet<(uint, KRootKind, int, uint)>();
        foreach (var r in capture.Roots())
        {
            ct.ThrowIfCancellationRequested();
            var index = IndexOf(r.Address);
            if (index == KHeapFormat.NullIndex) continue;
            var description = strings.Add(r.Description);
            if (!seen.Add((index, r.Kind, r.ThreadId, description))) continue;
            roots.Add(new KRoot { Object = index, Kind = (byte)r.Kind, ThreadId = (uint)r.ThreadId, DescriptionId = description });
            if (roots.Count >= 1_000_000)
            {
                reasons.Add("Stopped at the limit of 1,000,000 roots.");
                break;
            }
        }

        // A cut-off graph cannot say what is unreachable, so nothing is called garbage then.
        var computeGarbage = options.DetectGarbage && !options.TypesOnly && reasons.Count == 0;
        long? reachable = null, garbageBytes = null;
        int? garbage = null;
        if (computeGarbage)
        {
            progress?.Invoke("reachability", 0, n);
            var visited = Reachable(firstEdge, writer.ReadBack(KSection.Edges), roots, generations);
            long bytes = 0;
            var count = 0;
            for (var i = 0; i < n; i++)
            {
                if (visited[i]) continue;
                flags[i] |= (byte)KObjectFlags.Garbage;
                count++;
                bytes += sizes[i];
            }
            garbage = count;
            garbageBytes = bytes;
            reachable = total - bytes;
        }

        progress?.Invoke("write", 0, n);
        var types = new KType[capture.Types.Count];
        var fields = new List<KField>();
        var bases = new uint[types.Length];
        for (var t = 0; t < types.Length; t++)
        {
            var def = capture.Types[t];
            bases[t] = strings.Add(string.Join('\n', def.Bases));
            types[t] = new KType
            {
                NameId = strings.Add(def.Name), ModuleId = strings.Add(def.Module), ElementNameId = strings.Add(def.ElementName),
                Flags = (uint)def.Flags, FirstField = (uint)fields.Count, FieldCount = (uint)def.Fields.Count,
            };
            foreach (var f in def.Fields)
                fields.Add(new KField { NameId = strings.Add(f.Name), TypeNameId = strings.Add(f.TypeName), Kind = (uint)f.Kind });
        }
        writer.Section<ulong>(KSection.Address, CollectionsMarshal.AsSpan(addresses));
        writer.Section<uint>(KSection.TypeId, CollectionsMarshal.AsSpan(typeIds));
        writer.Section<uint>(KSection.Size, CollectionsMarshal.AsSpan(sizes));
        if (!options.TypesOnly) writer.Section<uint>(KSection.FirstEdge, firstEdge);
        writer.Section<byte>(KSection.Generation, CollectionsMarshal.AsSpan(generations));
        writer.Section<byte>(KSection.Flags, CollectionsMarshal.AsSpan(flags));
        writer.Section<KRoot>(KSection.Roots, CollectionsMarshal.AsSpan(roots));
        writer.Section<KType>(KSection.Types, types);
        writer.Section<uint>(KSection.BaseTypes, bases);
        writer.Section<KField>(KSection.Fields, CollectionsMarshal.AsSpan(fields));
        writer.Section<byte>(KSection.Strings, strings.Serialize());

        if (capture.Unreadable > 0) reasons.Add($"{capture.Unreadable} objects or memory ranges could not be read.");
        var fileFlags = (reasons.Count > 0 ? KFileFlags.Partial : 0) | (options.TypesOnly ? KFileFlags.TypesOnly : 0)
            | (valuesTruncated ? KFileFlags.ValuesTruncated : 0) | (computeGarbage ? KFileFlags.GarbageComputed : 0);
        writer.Complete(fileFlags, n, edges, types.Length, roots.Count);

        return new BuildResult(n, edges, types.Length, roots.Count, total, byGeneration, reachable, garbage, garbageBytes,
            reasons.Count > 0, reasons.Count > 0 ? string.Join(" ", reasons) : null, capture.Unreadable, valuesTruncated, new FileInfo(path).Length);
    }

    /// <summary>Breadth-first from the roots. Frozen (non-GC) objects are never collected, so they are seeds too.</summary>
    public static bool[] Reachable(uint[] firstEdge, uint[] edges, IReadOnlyList<KRoot> roots, IReadOnlyList<byte> generations)
    {
        var n = firstEdge.Length - 1;
        var visited = new bool[n];
        var queue = new int[n];
        int head = 0, tail = 0;

        void Visit(int i)
        {
            if (visited[i]) return;
            visited[i] = true;
            queue[tail++] = i;
        }

        foreach (var r in roots) Visit((int)r.Object);
        for (var i = 0; i < n; i++)
            if (generations[i] == KGen.Frozen) Visit(i);
        while (head < tail)
        {
            var i = queue[head++];
            for (var e = firstEdge[i]; e < firstEdge[i + 1]; e++) Visit((int)edges[e]);
        }
        return visited;
    }

    private static int Encode(HeapTypeDef type, ValueBuffer value, byte[] into, Func<ulong, uint> indexOf)
    {
        var payload = into.AsSpan(ValueRecord.HeaderBytes);
        int length;
        if (value.Text is { } text)
        {
            BinaryPrimitives.WriteUInt64LittleEndian(payload, value.TextHash);
            var take = Math.Min(text.Length, ValueBuffer.MaxTextChars);
            if (take > 0 && take < text.Length && char.IsHighSurrogate(text[take - 1])) take--;
            length = 8 + Encoding.UTF8.GetBytes(text.AsSpan(0, take), payload[8..]);
        }
        else
        {
            var isArray = (type.Flags & KTypeFlags.Array) != 0;
            var count = Math.Min(value.Slots.Count, ValueBuffer.MaxFields);
            for (var s = 0; s < count; s++)
            {
                var bits = value.Slots[s];
                var field = isArray ? 0 : s;
                var kind = field < type.Fields.Count ? type.Fields[field].Kind : KFieldKind.Other;
                if (kind == KFieldKind.Reference) bits = bits == 0 ? ulong.MaxValue : indexOf(bits);
                BinaryPrimitives.WriteUInt64LittleEndian(payload[(s * 8)..], bits);
            }
            length = count * 8;
        }
        BinaryPrimitives.WriteUInt32LittleEndian(into, value.Length);
        BinaryPrimitives.WriteUInt16LittleEndian(into.AsSpan(4), (ushort)length);
        return ValueRecord.HeaderBytes + length;
    }
}

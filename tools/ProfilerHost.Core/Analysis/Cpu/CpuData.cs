using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Analysis.Cpu;

/// <summary>What the sampler saw at the top of the stack (CPU_ANALYSIS.md).</summary>
public enum SampleKind : byte
{
    /// <summary>The thread was running managed code.</summary>
    Running = 0,
    /// <summary>The thread was outside managed code in a method known to block (sleep, lock, I/O).</summary>
    Waiting = 1,
    /// <summary>The thread was outside managed code and we cannot tell whether it was working or waiting.</summary>
    Native = 2,
}

/// <summary>One sample in `cpu.kca`: 20 bytes, sorted by time.</summary>
[StructLayout(LayoutKind.Sequential, Pack = 1)]
public struct SampleRecord
{
    public const int Size = 20;
    public const byte Idle = 1;

    public uint TimeUs;
    public uint WeightUs;
    public int Node;
    /// <summary>IL offset in the leaf method, -1 = unknown.</summary>
    public int IlOffset;
    public ushort Thread;
    public SampleKind Kind;
    public byte Flags;
}

public sealed record MethodRecord(
    string Name, string TypeName, string Namespace, string RawName, string Module, string? ModulePath, int Token, Guid PdbGuid, bool IsFramework);

public sealed record ThreadRecord(
    int ThreadId, bool IsUi, string? UiConfidence, bool IsThreadPool, bool IsMain, string Role, double StartMs, double EndMs, int Samples);

public sealed record Gap(double FromMs, double ToMs);

public sealed record CpuMeta(
    double DurationMs, double MedianIntervalMs, long SampleCount, long LostEvents, long TruncatedStacks, bool Capped,
    Gap[] Gaps, ThreadRecord[] Threads, double BuildMs, long PeakWorkingSetBytes);

/// <summary>
/// The analysis cache of one session. Method and stack-node tables are held in memory; samples stay on disk and are
/// read in blocks for every aggregation.
/// </summary>
public sealed class CpuData
{
    /// <summary>Synthetic methods, always present.</summary>
    public const int ExternalMethod = 0, TruncatedMethod = 1;

    public const byte NodeIdleWhenWaiting = 1, NodeAlwaysIdle = 2;

    private const uint Magic = 0x3141434B; // "KCA1"
    private const int Version = 1;
    private const int BlockRecords = 16 * 1024;

    public required CpuMeta Meta { get; init; }
    public required MethodRecord[] Methods { get; init; }
    public required int[] NodeParent { get; init; } // -1 = root; a parent always has a smaller index than its child
    public required int[] NodeMethod { get; init; }
    public required byte[] NodeFlags { get; init; }
    public required string Path { get; init; }
    private long _samplesOffset;

    public static void Write(string path, CpuMeta meta, IReadOnlyList<MethodRecord> methods, IReadOnlyList<int> parents,
        IReadOnlyList<int> nodeMethods, IReadOnlyList<byte> flags, IEnumerable<SampleRecord> samples)
    {
        var temp = path + ".tmp";
        using (var file = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16))
        using (var w = new BinaryWriter(file, Encoding.UTF8))
        {
            w.Write(Magic);
            w.Write(Version);
            var json = JsonSerializer.SerializeToUtf8Bytes(meta, Json.Options);
            w.Write(json.Length);
            w.Write(json);

            var strings = new List<string>();
            var ids = new Dictionary<string, int>(StringComparer.Ordinal);
            int S(string? s)
            {
                s ??= "";
                if (!ids.TryGetValue(s, out var id))
                {
                    ids[s] = id = strings.Count;
                    strings.Add(s);
                }
                return id;
            }
            var rows = methods.Select(m => (m, new[] { S(m.Name), S(m.TypeName), S(m.Namespace), S(m.RawName), S(m.Module), S(m.ModulePath) })).ToArray();
            w.Write(strings.Count);
            foreach (var s in strings) w.Write(s);
            w.Write(rows.Length);
            foreach (var (m, s) in rows)
            {
                foreach (var id in s) w.Write(id);
                w.Write(m.Token);
                w.Write(m.PdbGuid.ToByteArray());
                w.Write(m.IsFramework);
            }
            w.Write(parents.Count);
            for (var i = 0; i < parents.Count; i++)
            {
                w.Write(parents[i]);
                w.Write(nodeMethods[i]);
                w.Write(flags[i]);
            }
            var countAt = file.Position;
            w.Write(0L);
            long count = 0;
            foreach (var sample in samples)
            {
                var copy = sample;
                w.Write(MemoryMarshal.AsBytes(new Span<SampleRecord>(ref copy)));
                count++;
            }
            w.Flush();
            file.Position = countAt;
            w.Write(count);
        }
        File.Move(temp, path, overwrite: true);
    }

    /// <returns>null when the file is missing, damaged or from another version: build it again.</returns>
    public static CpuData? TryLoad(string path)
    {
        try
        {
            using var file = File.OpenRead(path);
            using var r = new BinaryReader(file, Encoding.UTF8);
            if (r.ReadUInt32() != Magic || r.ReadInt32() != Version) return null;
            var meta = JsonSerializer.Deserialize<CpuMeta>(r.ReadBytes(r.ReadInt32()), Json.Options)!;
            var strings = new string[r.ReadInt32()];
            for (var i = 0; i < strings.Length; i++) strings[i] = r.ReadString();
            var methods = new MethodRecord[r.ReadInt32()];
            for (var i = 0; i < methods.Length; i++)
            {
                string S() => strings[r.ReadInt32()];
                string name = S(), type = S(), ns = S(), raw = S(), module = S(), modulePath = S();
                methods[i] = new(name, type, ns, raw, module, modulePath.Length == 0 ? null : modulePath, r.ReadInt32(), new Guid(r.ReadBytes(16)), r.ReadBoolean());
            }
            var n = r.ReadInt32();
            int[] parents = new int[n], nodeMethods = new int[n];
            var flags = new byte[n];
            for (var i = 0; i < n; i++)
            {
                parents[i] = r.ReadInt32();
                nodeMethods[i] = r.ReadInt32();
                flags[i] = r.ReadByte();
            }
            var samples = r.ReadInt64();
            if (samples != meta.SampleCount || file.Length - file.Position != samples * SampleRecord.Size) return null;
            return new CpuData
            {
                Meta = meta, Methods = methods, NodeParent = parents, NodeMethod = nodeMethods, NodeFlags = flags,
                Path = path, _samplesOffset = file.Position,
            };
        }
        catch (Exception e) when (e is IOException or JsonException or ArgumentException or IndexOutOfRangeException or OverflowException or NullReferenceException)
        {
            return null;
        }
    }

    public delegate void SampleVisitor(in SampleRecord sample);

    /// <summary>Visits the samples with fromUs ≤ time &lt; toUs, reading the file block by block.</summary>
    public void ForEachSample(long fromUs, long toUs, SampleVisitor visit, CancellationToken ct = default)
    {
        using var file = new FileStream(Path, FileMode.Open, FileAccess.Read, FileShare.Read, 1);
        var block = new byte[BlockRecords * SampleRecord.Size];
        long low = 0, high = Meta.SampleCount;
        Span<byte> time = stackalloc byte[4];
        while (low < high) // first sample at or after fromUs
        {
            var mid = (low + high) / 2;
            file.Position = _samplesOffset + mid * SampleRecord.Size;
            file.ReadExactly(time);
            if (BitConverter.ToUInt32(time) < fromUs) low = mid + 1;
            else high = mid;
        }
        file.Position = _samplesOffset + low * SampleRecord.Size;
        for (var left = Meta.SampleCount - low; left > 0;)
        {
            ct.ThrowIfCancellationRequested();
            var take = (int)Math.Min(left, BlockRecords);
            var bytes = block.AsSpan(0, take * SampleRecord.Size);
            file.ReadExactly(bytes);
            foreach (ref readonly var s in MemoryMarshal.Cast<byte, SampleRecord>(bytes))
            {
                if (s.TimeUs >= toUs) return;
                visit(in s);
            }
            left -= take;
        }
    }
}

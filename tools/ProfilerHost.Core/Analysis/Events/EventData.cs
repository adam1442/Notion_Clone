using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Analysis.Events;

// All times are milliseconds from the start of the recording. `null` = the runtime did not report it.

public sealed class GcRecord
{
    public long Index { get; set; }
    public int Generation { get; set; }
    public string Reason { get; set; } = "";
    /// <summary>"blocking", "background" or "foreground" (a blocking GC during a background one).</summary>
    public string Type { get; set; } = "blocking";
    public double StartMs { get; set; }
    public double DurationMs { get; set; }
    /// <summary>Time the app's threads were stopped for this GC (suspend → restart), summed over its suspensions.</summary>
    public double PauseMs { get; set; }
    public bool? Compacting { get; set; }
    public long? PromotedBytes { get; set; }
    public long? HeapBeforeBytes { get; set; }
    public long? HeapAfterBytes { get; set; }
    /// <summary>Gen0, gen1, gen2, LOH, POH.</summary>
    public long[]? SizeBefore { get; set; }
    public long[]? SizeAfter { get; set; }
    public long[]? Fragmentation { get; set; }
}

public sealed record Pause(double StartMs, double DurationMs, long GcIndex);
public sealed record PoolAdjustment(double TMs, int Threads, int Reason);
public sealed record PoolActive(double TMs, int Active);
public sealed record JitMethod(string Name, string Module, double StartMs, double DurationMs);
public sealed record AssemblyLoadInfo(string Name, double StartMs, double? DurationMs);
public sealed record CounterPoint(double TMs, double Value, double IntervalSec);

public sealed class CounterSeries
{
    public string Name { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public string Units { get; set; } = "";
    /// <summary>true: the value is an increment over the interval; shown as a rate per second.</summary>
    public bool IsRate { get; set; }
    public List<CounterPoint> Points { get; set; } = [];
}

[StructLayout(LayoutKind.Sequential, Pack = 1)]
public struct ExceptionRecord
{
    public double TimeMs;
    public int ThreadId, Type, Message, Node, SiteIl;
}

[StructLayout(LayoutKind.Sequential, Pack = 1)]
public struct ContentionRecord
{
    public double StartMs, DurationMs;
    public int ThreadId, OwnerThreadId /* 0 = unknown */, Node, SiteIl;
}

[StructLayout(LayoutKind.Sequential, Pack = 1)]
public struct AllocationRecord
{
    public double TimeMs, Bytes, Count /* NaN = unknown */;
    public long ObjectSize;
    public int Type, Node, ThreadId;
    public byte Large;
}

public sealed class EventHeader
{
    public List<string> Strings { get; set; } = [];
    public List<GcRecord> Gcs { get; set; } = [];
    public List<Pause> Pauses { get; set; } = [];
    public List<PoolAdjustment> PoolAdjustments { get; set; } = [];
    public List<PoolActive> PoolActive { get; set; } = [];
    public List<JitMethod> SlowestJit { get; set; } = [];
    public List<AssemblyLoadInfo> Assemblies { get; set; } = [];
    public List<CounterSeries> Counters { get; set; } = [];
    public long JitStarted { get; set; }
    public long JitTimed { get; set; }
    public double JitTotalMs { get; set; }
    public long JittedMethods { get; set; }
    public long PrecompiledMethods { get; set; }
    public double? TimeToMainMs { get; set; }
    public long ExceptionTotal { get; set; }
    public long ContentionTotal { get; set; }
    public long AllocationTotal { get; set; }
    /// <summary>"allocationSampled" (.NET 10+), "allocationTick", or "none".</summary>
    public string AllocationSource { get; set; } = "none";
    public bool Capped { get; set; }
    public double BuildMs { get; set; }
}

/// <summary>`cache/events.kev`: a JSON header followed by three arrays of fixed-size records.</summary>
public sealed class EventCache
{
    private const uint Magic = 0x3156454B; // "KEV1"
    private const int Version = 1;

    public EventHeader Header { get; init; } = new();
    public ExceptionRecord[] Exceptions { get; init; } = [];
    public ContentionRecord[] Contentions { get; init; } = [];
    public AllocationRecord[] Allocations { get; init; } = [];

    public string Text(int id) => id >= 0 && id < Header.Strings.Count ? Header.Strings[id] : "";

    public void Write(string path)
    {
        var temp = path + ".tmp";
        using (var file = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 16))
        {
            using var w = new BinaryWriter(file, Encoding.UTF8);
            w.Write(Magic);
            w.Write(Version);
            var json = JsonSerializer.SerializeToUtf8Bytes(Header, Json.Options);
            w.Write(json.Length);
            w.Write(json);
            WriteArray(w, Exceptions);
            WriteArray(w, Contentions);
            WriteArray(w, Allocations);
        }
        File.Move(temp, path, overwrite: true);
    }

    private static void WriteArray<T>(BinaryWriter w, T[] items) where T : unmanaged
    {
        w.Write(items.Length);
        w.Write(MemoryMarshal.AsBytes(items.AsSpan()));
    }

    private static T[] ReadArray<T>(BinaryReader r) where T : unmanaged
    {
        var items = new T[r.ReadInt32()];
        r.BaseStream.ReadExactly(MemoryMarshal.AsBytes(items.AsSpan()));
        return items;
    }

    /// <returns>null when the file is missing, damaged or from another version: build it again.</returns>
    public static EventCache? TryLoad(string path)
    {
        try
        {
            using var file = File.OpenRead(path);
            using var r = new BinaryReader(file, Encoding.UTF8);
            if (r.ReadUInt32() != Magic || r.ReadInt32() != Version) return null;
            var header = JsonSerializer.Deserialize<EventHeader>(r.ReadBytes(r.ReadInt32()), Json.Options)!;
            var exceptions = ReadArray<ExceptionRecord>(r);
            var contentions = ReadArray<ContentionRecord>(r);
            var allocations = ReadArray<AllocationRecord>(r);
            return new() { Header = header, Exceptions = exceptions, Contentions = contentions, Allocations = allocations };
        }
        catch (Exception e) when (e is IOException or JsonException or ArgumentException or OverflowException or UnauthorizedAccessException)
        {
            return null;
        }
    }
}

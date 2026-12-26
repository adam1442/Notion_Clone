using System.Globalization;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Events;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Store;

namespace ProfilerHost.Core.Insights;

/// <summary>What a rule needs before it may speak (evidence discipline: no data = "not evaluated", never "all good").</summary>
public enum Need { Samples, Alloc, Contention, Startup, UiThread, Counters, Snapshot, Pool }

/// <summary>One time series cut into equal buckets. `V` is NaN where the runtime did not report a value.</summary>
public sealed record Bucketed(double StepMs, double[] V)
{
    public static readonly Bucketed Empty = new(1000, []);
    public bool Any => V.Any(v => !double.IsNaN(v));
    public double Max => V.Where(v => !double.IsNaN(v)).DefaultIfEmpty(0).Max();
}

public sealed record TopHeapType(string Type, long Bytes, double Percent, bool IsUserType);

/// <summary>
/// Everything the rules read: plain data, no files. The builder fills it from the analysis caches; tests build it by hand, so every rule
/// can be tested without a recording. `null` / empty = "no data", never "zero".
/// </summary>
public sealed class InsightInput
{
    public string SessionId { get; set; } = "";
    /// <summary>quick | cpu | memory | startup | full</summary>
    public string Profile { get; set; } = "full";
    public double DurationMs { get; set; } = 30_000;
    /// <summary>Debug | Release | unknown</summary>
    public string Configuration { get; set; } = "Release";
    public string? RuntimeVersion { get; set; }
    public string? Arch { get; set; }
    public string? Tfm { get; set; }
    /// <summary>From the app's runtimeconfig.json; null = could not be read.</summary>
    public bool? ServerGc { get; set; }
    public bool IsDesktopApp { get; set; }

    public long LostEvents { get; set; }
    public long EventsSeen { get; set; } = 100_000;
    public bool Partial { get; set; }
    public bool Truncated { get; set; }

    public bool HasSamples { get; set; } = true;
    public GcInfo? Gc { get; set; }
    public IReadOnlyList<GcRecord> Gcs { get; set; } = [];
    public AllocInfo? Alloc { get; set; }
    public IReadOnlyList<AllocTypeRow> AllocTypes { get; set; } = [];
    public IReadOnlyList<LargeAllocRow> LargeAllocs { get; set; } = [];
    public ExceptionInfo? Exceptions { get; set; }
    public IReadOnlyList<ExceptionGroupRow> ExceptionGroups { get; set; } = [];
    public LockInfo? Locks { get; set; }
    public IReadOnlyList<LockRow> LockRows { get; set; } = [];
    public IReadOnlyList<ThreadListRow> Threads { get; set; } = [];
    public Starvation? Starvation { get; set; }
    public StartupInfo? Startup { get; set; }
    public FreezeInfo? FreezeInfo { get; set; }
    public IReadOnlyList<FreezeRow> Freezes { get; set; } = [];
    public CpuSummary? Cpu { get; set; }
    public IReadOnlyList<HotSpotRow> HotSpots { get; set; } = [];

    public Bucketed CpuPercent { get; set; } = Bucketed.Empty;
    public Bucketed AllocBytesPerSec { get; set; } = Bucketed.Empty;
    public Bucketed ExceptionsPerSec { get; set; } = Bucketed.Empty;
    public Bucketed WorkingSet { get; set; } = Bucketed.Empty;
    public Bucketed GcHeap { get; set; } = Bucketed.Empty;

    /// <summary>Memory snapshot results (null = no snapshot was analysed).</summary>
    public IReadOnlyList<HeapFinding>? HeapFindings { get; set; }
    public bool HeapPartial { get; set; }
    public long? DuplicateStringBytes { get; set; }
    public IReadOnlyList<TopHeapType> TopTypes { get; set; } = [];

    public bool HasUiThread => HasSamples && FreezeInfo is not null && Threads.Any(t => t.IsUi);
    public double Seconds => Math.Max(0.001, DurationMs / 1000);

    /// <summary>The preset that records what is missing; the UI maps it to a wizard/preset id.</summary>
    public bool Has(Need need, out string reason, out string? preset)
    {
        reason = "";
        preset = null;
        switch (need)
        {
            case Need.Samples when !HasSamples:
                reason = "Record with the CPU profile to check where time is spent."; preset = "cpu"; return false;
            case Need.Alloc when Alloc is null || Alloc.Source == "none":
                reason = "Record with the Memory profile to check allocations."; preset = "memory"; return false;
            case Need.Contention when Profile is not ("cpu" or "full"):
                reason = "Record with the CPU profile to check locks and threads."; preset = "cpu"; return false;
            case Need.Pool when Profile is not ("cpu" or "full") || Starvation is null:
                reason = "Record with the CPU profile to check the thread pool."; preset = "cpu"; return false;
            case Need.Startup when Profile is not ("startup" or "full") || Startup is null:
                reason = "Record with the Startup profile (the app is started for you) to check how fast it starts."; preset = "startup"; return false;
            case Need.UiThread when !HasUiThread:
                reason = HasSamples ? "No window (UI) thread was found in this recording." : "Record with the CPU profile to check the window thread.";
                preset = HasSamples ? null : "cpu"; return false;
            case Need.Counters when !CpuPercent.Any && !WorkingSet.Any:
                reason = "No live counters were recorded."; preset = "find"; return false;
            case Need.Snapshot when HeapFindings is null:
                reason = "Take a heap snapshot (Memory page) to check for leaks."; preset = "memory"; return false;
        }
        return true;
    }
}

/// <summary>Number formatting that never depends on the OS locale.</summary>
public static class Fmt
{
    private static readonly CultureInfo C = CultureInfo.InvariantCulture;
    public static string Num(double v, int digits = 1) => Math.Round(v, digits).ToString("0." + new string('#', digits), C);
    public static string Ms(double ms) => ms >= 10_000 ? Num(ms / 1000, 0) + " s" : ms >= 1000 ? Num(ms / 1000, 1) + " s" : Num(ms, 0) + " ms";
    public static string Pct(double p) => Num(p, p < 10 ? 1 : 0) + " %";
    public static string Bytes(double b)
    {
        var a = Math.Abs(b);
        return a >= 1024.0 * 1024 * 1024 ? Num(b / (1024.0 * 1024 * 1024), 1) + " GB" : a >= 1024.0 * 1024 ? Num(b / (1024.0 * 1024), 1) + " MB" : a >= 1024 ? Num(b / 1024, 0) + " KB" : Num(b, 0) + " B";
    }
    public static string Int(long n) => n.ToString("N0", C).Replace(',', ' ');
}

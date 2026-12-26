using System.Text.Json.Serialization;
using ProfilerHost.Core.Store;

namespace ProfilerHost.Core.Analysis.Cpu;

// PROTOCOL.md ▸ analyze.start, query, symbols.resolve.
public sealed record TimeRange(double FromMs, double ToMs);
public sealed record SortSpec(string Key, bool Desc);

public sealed record QueryParams
{
    public string View { get; init; } = "";
    public string SessionId { get; init; } = "";
    public string SessionsDir { get; init; } = "";
    public string WorkspaceKey { get; init; } = "";
    public TimeRange? Range { get; init; }
    public int[]? Threads { get; init; }
    public string? Mode { get; init; }
    public SortSpec? Sort { get; init; }
    public int Offset { get; init; }
    public int Limit { get; init; }
    public string? Filter { get; init; }
    public int? ParentId { get; init; }
    /// <summary>"all" (default, wall-clock sample time) or "running" (samples in managed code only).</summary>
    public string? Samples { get; init; }
    public bool IncludeIdle { get; init; }
    public bool MyCodeOnly { get; init; }
    public bool CollapseExternal { get; init; }
    /// <summary>Assembly names of the user's projects; without them everything outside the .NET framework counts.</summary>
    public string[]? UserModules { get; init; }
    public string[]? OutputDirs { get; init; }
    public string? Module { get; init; }
    public string? NamespacePrefix { get; init; }
    /// <summary>Buckets of a time series (default 1 000, at most 2 000).</summary>
    public int? Points { get; init; }
    /// <summary>`ui.freezes`: shortest stretch to report, default 100 ms.</summary>
    public double? ThresholdMs { get; init; }
    /// <summary>`cpu.diff` only: the recording to compare with (the "before"). `SessionId` is the open recording ("now").</summary>
    public string? CompareSessionId { get; init; }
}

public sealed record Series(string Id, string Unit, string Label, bool Estimate, double[] T, double?[] V)
{
    /// <summary>For level values: the smallest value in each bucket (`V` is the largest).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public double?[]? Min { get; init; }
}

public sealed record CpuSummary(
    string Samples, double TotalMs, long TotalSamples, long RunningSamples, long WaitingSamples, long NativeSamples,
    long IdleSamplesHidden, long TruncatedStacks, double MedianIntervalMs, double DurationMs, Gap[] Gaps, bool Capped);

public sealed record QueryResult(
    string View, int Total, int Offset, IReadOnlyList<object> Rows, IReadOnlyList<Series>? Series, string TimeKind,
    long LostEvents, bool Partial, CpuSummary Summary)
{
    /// <summary>Summary of a runtime view (GC totals, starvation…).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public object? Info { get; init; }
}

public sealed record MethodDto(
    int MethodId, string Name, string TypeName, string Namespace, string Module, int? Token, bool IsUserCode,
    string? File, int? Line, string RawName, bool IsGenerated, string? SourceHint);

public record HotSpotRow(
    int Id, int MethodId, MethodDto Method, long InclusiveSamples, long ExclusiveSamples, double InclusiveMs, double ExclusiveMs,
    string TimeKind, long WaitSamples, long NativeSamples, double PercentOfTotal, double PercentSelf);

public sealed record CallTreeRow(
    int Id, int? ParentId, int MethodId, MethodDto Method, long InclusiveSamples, long ExclusiveSamples, double InclusiveMs,
    double ExclusiveMs, string TimeKind, long WaitSamples, long NativeSamples, double PercentOfTotal, double PercentSelf,
    int ChildCount, bool Recursive);

public sealed record FlameRow(int Id, int Depth, double StartFraction, double WidthFraction, int? MethodId, string Name, long Samples, double Ms, int Merged, string Category, double SelfMs);

/// <summary>`FlameRow.Category`: how a frame is coloured. `wait` = the frame's own samples are mostly waiting/native, `other` = merged small frames.</summary>
public static class FlameCategory
{
    public const string User = "user", Framework = "framework", Wait = "wait", Gc = "gc", Other = "other";
}

public sealed record ThreadRow(
    int ThreadId, string Role, bool IsUi, string? UiConfidence, bool IsThreadPool, bool IsMain, double StartMs, double EndMs,
    long Samples, long WaitSamples, long NativeSamples, long IdleSamples, double Ms, double RunningMs);

public sealed record LineRow(string? File, int? Line, long Samples, double Ms, double PercentOfMethod);

public sealed record AnalyzeResult(SessionInfo Summary);
public sealed record AnalyzeProgressData(long RequestId, string Phase, double? Percent, long EventsRead);
public sealed record SymbolsParams(string SessionId, string SessionsDir, string WorkspaceKey, int[] MethodIds, string[]? OutputDirs = null, string[]? UserModules = null);
public sealed record SymbolsResult(IReadOnlyList<MethodDto> Methods);

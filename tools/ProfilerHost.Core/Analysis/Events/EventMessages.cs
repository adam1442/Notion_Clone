using ProfilerHost.Core.Analysis.Cpu;

namespace ProfilerHost.Core.Analysis.Events;

// PROTOCOL.md ▸ Runtime views. Rows of `query`; `info` is the view's summary.

public sealed record GcInfo(
    int Count, int Gen0, int Gen1, int Gen2, int Induced, double TotalPauseMs, double P50PauseMs, double P95PauseMs,
    double MaxPauseMs, double TimeInGcPercent, long? MaxHeapBytes, long? CommittedBytes, IReadOnlyList<PauseBucket> PauseHistogram);

/// <summary>Pauses with `FromMs` ≤ length &lt; `ToMs` (`ToMs: null` = and longer).</summary>
public sealed record PauseBucket(double FromMs, double? ToMs, int Count);

public sealed record AllocTypeRow(int Id, string TypeName, long EstimatedBytes, long? EstimatedCount, int Samples, double Percent, bool Estimate, MethodDto? TopMethod);
public sealed record AllocSiteRow(int Id, MethodDto? Method, long EstimatedBytes, int Samples, double Percent, bool Estimate, string TopType, IReadOnlyList<MethodDto> Stack);
public sealed record LargeAllocRow(int Id, double TimeMs, string TypeName, long ObjectBytes, int ThreadId, MethodDto? Method);
public sealed record AllocInfo(string Source, bool Estimate, long EstimatedBytes, int Samples, double? BytesPerSecond, bool Capped);

public sealed record ExceptionGroupRow(
    int Id, string TypeName, string Message, long Count, double FirstMs, double LastMs, MethodDto? TopMethod, string? File, int? Line);
public sealed record ExceptionRow(int Id, double TimeMs, int ThreadId, string TypeName, string Message, MethodDto? Method, string? File, int? Line);
public sealed record ExceptionInfo(long Total, int Listed, int Groups, bool FirstChance, bool Capped);

public sealed record LockRow(
    int Id, long Contentions, double TotalWaitMs, double MaxWaitMs, MethodDto? Method, string? File, int? Line, int? OwnerThreadId, int Threads, bool Estimated = false);
public sealed record LockThread(int ThreadId, long Contentions, double WaitMs);
public sealed record LockInfo(long Contentions, double TotalWaitMs, IReadOnlyList<LockThread> Threads, bool Capped);

public sealed record ThreadListRow(
    int ThreadId, string? Name, string Role, bool IsUi, bool IsThreadPool, double StartMs, double EndMs, long Samples,
    double RunningPercent, double WaitingPercent, double NativePercent, double LockWaitMs, long Exceptions);
public sealed record Starvation(bool Suspected, int StarvationAdjustments, int BlockingAdjustments, int? MaxWorkerThreads, int? MaxQueueLength, double? FirstMs, string Reason);
public sealed record PoolInfo(Starvation Starvation, int Threads);

public sealed record JitRow(string Name, string Module, double StartMs, double DurationMs);
public sealed record StartupInfo(
    double? TimeToMainMs, long JittedMethods, double? JitTotalMs, long TimedMethods, long? PrecompiledMethods,
    double? PrecompiledPercent, int AssembliesLoaded, double? AssemblyLoadTotalMs, IReadOnlyList<AssemblyLoadInfo> SlowestAssemblies);

public sealed record CounterRow(string Name, string DisplayName, string Unit, int Points, double? Min, double? Average, double? Max, double? Last);

public sealed record FreezeRow(
    int Id, double StartMs, double DurationMs, double ResolutionMs, int ThreadId, string Severity, string Kind,
    string Confidence, bool Suspected, bool Ongoing, MethodDto? Culprit, string? File, int? Line, MethodDto? Leaf,
    IReadOnlyList<MethodDto> Stack, int Samples, double GcPauseMs, double LockWaitMs);
public sealed record FreezeInfo(double ThresholdMs, int Janky, int Freeze, int Hang, double StartupBusyMs, IReadOnlyList<int> Threads);

/// <summary>`Count` &gt; 1: several events were merged; `DurationMs` and `Label` are those of the longest.</summary>
public sealed record MarkerRow(string Kind, double StartMs, double DurationMs, int Count, string Label);

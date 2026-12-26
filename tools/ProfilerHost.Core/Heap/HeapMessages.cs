namespace ProfilerHost.Core.Heap;

// Wire messages of `snapshot.*` and `heap.*` (docs/profiler/PROTOCOL.md). TypeScript mirror: host/protocol.ts.

public sealed record SnapshotTakeParams
{
    public int Pid { get; init; }
    public string SessionsDir { get; init; } = "";
    public string WorkspaceKey { get; init; } = "";
    public string? SessionId { get; init; }
    public string? Name { get; init; }
    public bool CollectFirst { get; init; } = true;
    /// <summary>"full" (default) or "types".</summary>
    public string? Mode { get; init; }
    /// <summary>"auto" (default), "pss" (Windows) or "dump".</summary>
    public string? Source { get; init; }
    /// <summary>Continue although the pre-flight check says memory is low.</summary>
    public bool Force { get; init; }
    public int? MaxObjects { get; init; }
    public int? MaxFileMB { get; init; }
    /// <summary>The user's disk quota. Missing: no old session is deleted.</summary>
    public int? QuotaMB { get; init; }
}

/// <summary>snapshot.json.</summary>
public sealed record SnapshotInfo
{
    public int Schema { get; init; } = 1;
    public string SnapshotId { get; init; } = "";
    public string? SessionId { get; init; }
    public string Name { get; init; } = "";
    public string TakenUtc { get; init; } = "";
    /// <summary>Milliseconds since the session started; null for quick snapshots.</summary>
    public long? AtMs { get; init; }
    public int Pid { get; init; }
    public string ProcessName { get; init; } = "";
    public string RuntimeVersion { get; init; } = "";
    public string? Arch { get; init; }
    public string Configuration { get; init; } = "unknown";
    public string Source { get; init; } = "";
    public string Mode { get; init; } = "full";
    public bool CollectFirst { get; init; }
    /// <summary>The forced collection was seen to finish.</summary>
    public bool Collected { get; init; }
    public double? CollectMs { get; init; }
    public double PauseMs { get; init; }
    public long ObjectCount { get; init; }
    public long EdgeCount { get; init; }
    public int TypeCount { get; init; }
    public int RootCount { get; init; }
    public long TotalBytes { get; init; }
    public long? ReachableBytes { get; init; }
    public long? GarbageObjects { get; init; }
    public long? GarbageBytes { get; init; }
    /// <summary>gen0, gen1, gen2, LOH, POH, frozen, unknown.</summary>
    public long[] BytesByGeneration { get; init; } = [];
    public bool Partial { get; init; }
    public string? PartialReason { get; init; }
    public int UnreadableObjects { get; init; }
    public bool ValuesTruncated { get; init; }
    public bool StackRootsReliable { get; init; } = true;
    public long FileBytes { get; init; }
    public string HostVersion { get; init; } = "";
    public int FormatVersion { get; init; } = 1;
}

public sealed record SnapshotResult(SnapshotInfo Snapshot);
public sealed record SnapshotListResult(IReadOnlyList<SnapshotInfo> Snapshots);
public sealed record SnapshotProgressData(long RequestId, string Phase, int Percent, int Objects);

/// <summary>Parameters of every request about existing snapshots.</summary>
public sealed record HeapParams
{
    public string SessionsDir { get; init; } = "";
    public string WorkspaceKey { get; init; } = "";
    public string? SessionId { get; init; }
    public string SnapshotId { get; init; } = "";
    /// <summary>heap.diff: older and newer snapshot. heap.trend: `ids`, oldest first.</summary>
    public string? A { get; init; }
    public string? B { get; init; }
    public string[]? Ids { get; init; }
    public string? Name { get; init; }
    /// <summary>heap.paths: the object by position in the snapshot (alternative to `address` / `typeId`).</summary>
    public int? ObjectIndex { get; init; }
    public int MaxPaths { get; init; }
    public int MaxDepth { get; init; }
    /// <summary>heap.dominators: list the objects dominated by this object; absent = the top level.</summary>
    public int? Parent { get; init; }
    /// <summary>heap.leakCandidates thresholds (defaults 10 objects, 4096 bytes).</summary>
    public long? MinGrowthCount { get; init; }
    public long? MinGrowthBytes { get; init; }
    public int Offset { get; init; }
    public int Limit { get; init; }
    /// <summary>heap.types: bytes (default) | count | name. heap.diff: deltaBytes (default) | deltaCount | name.</summary>
    public string? Sort { get; init; }
    public string? Filter { get; init; }
    public string? NamespacePrefix { get; init; }
    public bool MyCodeOnly { get; init; }
    public string[]? UserModules { get; init; }
    public int MinCount { get; init; }
    public bool IncludeGarbage { get; init; }
    public int? TypeId { get; init; }
    public string? Address { get; init; }
}

public sealed record HeapTypeRow(
    int TypeId, string Type, string Module, long Count, long Bytes, double Percent, long[] Generations,
    bool IsArray, bool IsValueType, bool IsUserType);
public sealed record HeapTypesResult(int Total, IReadOnlyList<HeapTypeRow> Rows, long TotalCount, long TotalBytes, bool Partial);

public sealed record GenerationRow(int Generation, long Count, long Bytes);
public sealed record RootCountRow(string Kind, int Count);
public sealed record DuplicateStringRow(string Text, long Length, long Count, long WastedBytes);
public sealed record StringStats(long Count, long Bytes, bool Truncated, IReadOnlyList<DuplicateStringRow> Duplicates);
public sealed record HeapSummaryResult(
    SnapshotInfo Snapshot, IReadOnlyList<GenerationRow> Generations, IReadOnlyList<RootCountRow> Roots,
    StringStats Strings, IReadOnlyList<HeapTypeRow> TopTypes);

public sealed record HeapInstanceRow(string Address, long Size, int Generation, bool Garbage, string? Preview);
public sealed record HeapInstancesResult(int Total, IReadOnlyList<HeapInstanceRow> Rows);

public sealed record HeapFieldRow(string Name, string Type, string Value, string? Address);
public sealed record HeapRootRow(string Kind, string Description, int ThreadId);
public sealed record HeapObjectResult(
    string Address, int TypeId, string Type, long Size, int Generation, bool Garbage, bool Finalizable, long? Length,
    string? Text, IReadOnlyList<HeapFieldRow> Fields, bool FieldsTruncated, int ReferenceCount, IReadOnlyList<HeapRootRow> Roots);

public sealed record HeapDiffRow(string Type, string Module, long CountA, long CountB, long DeltaCount, long BytesA, long BytesB, long DeltaBytes, bool IsUserType);
public sealed record HeapDiffResult(int Total, IReadOnlyList<HeapDiffRow> Rows, long CountA, long CountB, long BytesA, long BytesB, bool Partial);

public sealed record HeapTrendRow(string Type, string Module, long[] Counts, long[] Bytes, bool IsUserType);
public sealed record HeapTrendResult(int Total, IReadOnlyList<HeapTrendRow> Rows, bool Partial);

namespace ProfilerHost.Core.Heap;

// Wire messages of heap.paths / dominators / retainedByType / topRetained / leakCandidates / findings
// (docs/profiler/PROTOCOL.md). TypeScript mirror: host/leakQueries.ts.

/// <summary>One object on a path. `Field`/`Index` say how the previous hop refers to it.</summary>
public sealed record PathHop(int ObjectIndex, string Address, int TypeId, string Type, string? Field, int? Index, long ShallowBytes, long? RetainedBytes, int Repeat);

public sealed record PathGroup(
    string Signature, int Count, string RootKind, string Root, bool MayBeConservative, bool Truncated,
    IReadOnlyList<PathHop> Hops, IReadOnlyList<string> FriendlySteps);

public sealed record HeapPathsResult(
    int TypeId, string Type, int Instances, int Sampled, int Unreached, IReadOnlyList<PathGroup> Groups, bool Partial, IReadOnlyList<string> Notes);

public sealed record HeapDominatorRow(
    string Kind, int? ObjectIndex, string? Address, int TypeId, string Type, long Count, long ShallowBytes, long RetainedBytes,
    double Percent, bool HasChildren, string Label);
public sealed record HeapDominatorResult(int Total, IReadOnlyList<HeapDominatorRow> Rows, long ReachableBytes, bool Partial, string? PartialReason);

public sealed record HeapRetainedTypeRow(int TypeId, string Type, string Module, long Count, long Bytes, long? RetainedBytes, double? Percent, bool IsUserType);
public sealed record HeapRetainedTypesResult(int Total, IReadOnlyList<HeapRetainedTypeRow> Rows, long ReachableBytes, bool Partial, string? PartialReason);

public sealed record LeakThresholds(long MinGrowthCount, long MinGrowthBytes);
public sealed record LeakCandidate(
    int TypeId, string Type, string Module, long[] Counts, long[] Bytes, long GrowthCount, long GrowthBytes, long? RetainedGrowthBytes,
    string Confidence, bool Suspected, bool IsUserType, string Why, PathGroup? TopPath);
public sealed record HeapLeakResult(
    int Total, IReadOnlyList<LeakCandidate> Rows, int Snapshots, bool OnlyTwoSnapshots, LeakThresholds Thresholds, bool Partial, IReadOnlyList<string> Notes);

public sealed record FindingEvidence(string Type, long Count, long Bytes, long? RetainedBytes, IReadOnlyList<string> Path, string? Detail);
public sealed record HeapFinding(
    string RuleId, string Title, string Severity, string Confidence, bool Suspected, IReadOnlyList<FindingEvidence> Evidence,
    string WhatHappened, string WhyItMatters, string HowToFix, string CodeExample, string? SourceHint, string FalsePositives);
public sealed record HeapFindingsResult(IReadOnlyList<HeapFinding> Findings, bool Partial, IReadOnlyList<string> Notes);

public sealed record HeapProgressData(long RequestId, string Phase, int Percent);

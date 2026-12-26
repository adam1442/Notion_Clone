using ProfilerHost.Core.Analysis.Cpu;

namespace ProfilerHost.Core.Insights;

// docs/profiler/INSIGHTS.md. Wire types of `insights.list` (TypeScript mirror: src/features/profiler/host/insightsQueries.ts).

public static class Severity
{
    public const string Critical = "critical", Warning = "warning", Info = "info", Good = "good";
    public static int Order(string s) => s switch { Critical => 0, Warning => 1, Info => 2, _ => 3 };
}

public static class Confidence
{
    public const string Measured = "measured", Estimated = "estimated", Suspected = "suspected";
}

public static class Category
{
    public const string Cpu = "cpu", Memory = "memory", Gc = "gc", Ui = "ui", Exceptions = "exceptions", Threads = "threads",
        Startup = "startup", Config = "config", Data = "data";
    public static readonly string[] All = [Cpu, Memory, Gc, Ui, Exceptions, Threads, Startup, Config, Data];
}

/// <summary>One line of the evidence table. `Advanced` rows are only sent in the advanced level.</summary>
public sealed record Evidence(string Metric, string Value, string? Unit = null, string? Threshold = null, TimeRange? Range = null, bool Advanced = false);

/// <summary>Where in the user's code (for "Show me in code"). Everything is optional: a type may be known without a file.</summary>
public sealed record CodeLocation(string? Method, string? Type, string? File, int? Line, int? MethodId = null);

/// <summary>Deep link into the profiler: a view, an optional selection (a type, a method id…) and a time range.</summary>
public sealed record RelatedView(string View, TimeRange? Range = null, string? Select = null);

public sealed record Finding
{
    public string Id { get; init; } = "";
    public string RuleId { get; init; } = "";
    public string Category { get; init; } = "";
    public string Severity { get; init; } = "info";
    public string Confidence { get; init; } = "measured";
    public string Title { get; init; } = "";
    public string WhatHappened { get; init; } = "";
    public string WhyItMatters { get; init; } = "";
    public string HowToFix { get; init; } = "";
    public string? CodeBefore { get; init; }
    public string? CodeAfter { get; init; }
    public IReadOnlyList<Evidence> Evidence { get; init; } = [];
    public IReadOnlyList<CodeLocation> Locations { get; init; } = [];
    public TimeRange? TimeRange { get; init; }
    public string LearnMoreKey { get; init; } = "";
    /// <summary>0–100; healthy findings have 0.</summary>
    public int ImpactScore { get; init; }
    public RelatedView? RelatedView { get; init; }
    /// <summary>Set on findings that were folded under another one with the same root cause.</summary>
    public string? GroupLeadId { get; init; }
    public IReadOnlyList<string> RelatedIds { get; init; } = [];
}

/// <summary>A rule that could not run, with the reason and the recording preset that would provide the data.</summary>
public sealed record NotEvaluated(string RuleId, string Category, string Reason, string? RecordPreset, int Count = 1);

public sealed record CategoryScore(string Category, int? Score, int Problems, int Warnings);

/// <summary>`Formula` is shown in a tooltip: the score is a heuristic, not a measurement.</summary>
public sealed record HealthScore(int? Score, string Label, IReadOnlyList<CategoryScore> Categories, string Formula);

public sealed record InsightsMeta(
    string SessionId, double DurationMs, string Profile, string Configuration, string? RuntimeVersion, string? Arch, string? Tfm,
    long LostEvents, bool Partial, bool Truncated, string[] Notes, int RulesRun, int HiddenCount, string Level, int SuppressedCount);

public sealed record InsightsResult(
    IReadOnlyList<Finding> Findings, IReadOnlyList<NotEvaluated> NotEvaluated, HealthScore Health, InsightsMeta Meta);

public sealed record InsightsParams
{
    public string SessionId { get; init; } = "";
    public string SessionsDir { get; init; } = "";
    public string WorkspaceKey { get; init; } = "";
    /// <summary>"beginner" (top 5 problems, no advanced evidence) or "advanced" (everything).</summary>
    public string Level { get; init; } = "beginner";
    /// <summary>Optional: also run the memory rules on this snapshot of the session (a graph analysis, so only on request).</summary>
    public string? SnapshotId { get; init; }
    public string[]? UserModules { get; init; }
    public string[]? OutputDirs { get; init; }
    /// <summary>Rule ids and finding ids the user chose to ignore; they are removed from the answer and the health score.</summary>
    public string[]? Suppressed { get; init; }
}

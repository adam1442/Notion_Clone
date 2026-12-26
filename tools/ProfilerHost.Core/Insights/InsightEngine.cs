using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Insights.Rules;

namespace ProfilerHost.Core.Insights;

/// <summary>
/// Runs every rule over one <see cref="InsightInput"/>, then ranks, groups and scores the findings. Deterministic: the same input always
/// gives the same findings in the same order (no clocks, no randomness, no hash-order dependence).
/// </summary>
public static class InsightEngine
{
    public const int BeginnerTop = 5;

    public static IReadOnlyList<IInsightRule> Rules { get; } =
    [
        new DataLostRule(), new DataTruncatedRule(), new DataShortRule(), new DataPartialSnapshotRule(),
        new DebugBuildRule(), new ServerGcRule(),
        new UiBlockedRule(), new UiSyncOverAsyncRule(), new UiSleepRule(), new UiSyncIoRule(), new UiLayoutHeavyRule(), new HealthyUiRule(),
        new CpuHotSpotRule(), new CpuBusyIdleRule(), new WaitMostlyRule(), new HealthyCpuRule(),
        new AllocHighRateRule(), new GcGen0StormRule(), new GcFrequentGen2Rule(), new GcLohChurnRule(), new GcLongPauseRule(),
        new GcTimeShareRule(), new GcExplicitRule(), new HealthyGcRule(),
        new MonotonicGrowthRule(), new HealthyMemoryRule(), new NativeGapRule(), new LargeTypeRule(), new DuplicateStringsRule(),
        new LeakEventHandlerRule(), new LeakDispatcherTimerRule(), new LeakStaticRule(), new LeakWindowRule(), new LeakWpfOtherRule(),
        new ExceptionStormRule(), new ExceptionRepeatedSiteRule(), new HealthyExceptionsRule(),
        new LockContentionRule(), new PoolStarvationRule(), new HealthyLocksRule(),
        new StartSlowRule(), new StartJitRule(),
    ];

    public static InsightsResult Run(InsightInput input, string level = "beginner", IReadOnlyCollection<string>? suppressed = null)
    {
        var notes = new List<string>();
        string? gate = null;
        if (input.DurationMs < T.MinDurationMs) gate = "The recording is shorter than 5 s, so only data-quality checks ran.";
        else if (DataLostRule.Ratio(input) > T.MaxLostRatio) gate = "Too many events were lost to trust the other results.";
        if (gate is not null) notes.Add(gate);

        var findings = new List<Finding>();
        var skipped = new List<NotEvaluated>();
        var evaluated = new HashSet<string>(StringComparer.Ordinal);
        var ran = 0;
        foreach (var rule in Rules)
        {
            if (gate is not null && rule.Category != Category.Data)
            {
                skipped.Add(new NotEvaluated(rule.Id, rule.Category, gate, "find"));
                continue;
            }
            if (rule.Check(input) is { } why)
            {
                skipped.Add(why);
                continue;
            }
            ran++;
            evaluated.Add(rule.Category);
            findings.AddRange(rule.Evaluate(input));
        }

        var ignore = new HashSet<string>(suppressed ?? [], StringComparer.Ordinal);
        var before = findings.Count;
        findings = findings.Where(f => !ignore.Contains(f.Id) && !ignore.Contains(f.RuleId)).ToList();
        var suppressedCount = before - findings.Count;

        findings = findings.Select(Normalize).ToList();
        // A healthy note next to a problem of the same area would contradict it.
        var troubled = findings.Where(f => f.Severity is Severity.Critical or Severity.Warning).Select(f => f.Category).ToHashSet(StringComparer.Ordinal);
        findings = findings.Where(f => f.Severity != Severity.Good || !troubled.Contains(f.Category)).ToList();

        var ranked = findings.Where(f => f.Severity != Severity.Good).OrderBy(f => -f.ImpactScore).ThenBy(f => Severity.Order(f.Severity)).ThenBy(f => f.Id, StringComparer.Ordinal).ToList();
        var good = findings.Where(f => f.Severity == Severity.Good).OrderBy(f => f.Id, StringComparer.Ordinal).ToList();
        ranked = Group(ranked);
        var all = ranked.Concat(good).ToList();

        var health = HealthScorer.Compute(all, evaluated);
        var leads = ranked.Count(f => f.GroupLeadId is null);
        if (level != "advanced") all = all.Select(f => f with { Evidence = f.Evidence.Where(e => !e.Advanced).ToList() }).ToList();

        var merged = skipped.GroupBy(s => (s.Reason, s.RecordPreset)).OrderBy(g => g.Min(s => s.Category), StringComparer.Ordinal).ThenBy(g => g.Key.Reason, StringComparer.Ordinal)
            .Select(g => g.OrderBy(s => s.RuleId, StringComparer.Ordinal).First() with { Count = g.Count() }).ToList();
        var meta = new InsightsMeta(input.SessionId, input.DurationMs, input.Profile, input.Configuration, input.RuntimeVersion, input.Arch, input.Tfm,
            input.LostEvents, input.Partial, input.Truncated, [.. notes], ran, Math.Max(0, leads - BeginnerTop), level, suppressedCount);
        return new InsightsResult(all, merged, health, meta);
    }

    /// <summary>Keeps the impact in the band of its severity, so a critical finding always outranks a warning.</summary>
    private static Finding Normalize(Finding f) => f with
    {
        ImpactScore = f.Severity switch
        {
            Severity.Critical => Math.Clamp(f.ImpactScore, 60, 100),
            Severity.Warning => Math.Clamp(f.ImpactScore, 25, 75),
            Severity.Info => Math.Clamp(f.ImpactScore, 5, 35),
            _ => 0,
        },
    };

    /// <summary>
    /// Findings with one root cause (the same method, or overlapping in time inside the UI/GC/CPU family) are folded under the strongest one.
    /// The members stay in the list (with `GroupLeadId`) but do not count towards the beginner top 5.
    /// </summary>
    private static List<Finding> Group(List<Finding> ranked)
    {
        var related = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        var lead = new Dictionary<string, string>(StringComparer.Ordinal);
        var seen = new List<Finding>();
        foreach (var f in ranked)
        {
            // Compare with every earlier finding (members too) and join the group of the first match.
            var match = seen.FirstOrDefault(g => SameRoot(g, f));
            if (match is not null)
            {
                var home = lead.TryGetValue(match.Id, out var l) ? l : match.Id;
                lead[f.Id] = home;
                if (!related.TryGetValue(home, out var list)) related[home] = list = [];
                list.Add(f.Id);
            }
            seen.Add(f);
        }
        return ranked.Select(f => lead.TryGetValue(f.Id, out var l) ? f with { GroupLeadId = l } : related.TryGetValue(f.Id, out var r) ? f with { RelatedIds = r } : f).ToList();
    }

    private static readonly HashSet<string> TimeFamily = [Category.Ui, Category.Gc, Category.Cpu, Category.Threads];

    private static bool SameRoot(Finding a, Finding b)
    {
        foreach (var x in a.Locations)
            foreach (var y in b.Locations)
                if (x.Method is not null && x.Method == y.Method && x.Type == y.Type) return true;
        if (a.TimeRange is { } ta && b.TimeRange is { } tb && TimeFamily.Contains(a.Category) && TimeFamily.Contains(b.Category)
            && (a.Category == Category.Ui || b.Category == Category.Ui) && a.Category != b.Category)
            return ta.FromMs <= tb.ToMs && tb.FromMs <= ta.ToMs;
        return false;
    }
}

/// <summary>
/// Health score (0–100), a heuristic and not a measurement:
/// penalty(finding) = base(severity) × (0.6 + 0.4 × impact/100) × (suspected ? 0.75 : 1) × (folded under another finding ? 0.5 : 1),
/// base = critical 32 · warning 16 · info 2 · good 0.  Per category: score = 100 − min(60, weight × Σ penalty).
/// Overall = 100 − Σ over categories of min(60, weight × Σ penalty), at least 0. Worse data can only add penalty, never remove it.
/// </summary>
public static class HealthScorer
{
    public const string Formula =
        "penalty = severity (critical 32, warning 16, info 2) x (0.6 + 0.4 x impact/100) x (0.75 if suspected) x (0.5 if repeated cause); " +
        "category score = 100 - min(60, weight x penalties); overall = 100 - sum of the category penalties. Heuristic, not a measurement.";

    public static readonly IReadOnlyDictionary<string, double> Weights = new Dictionary<string, double>
    {
        [Category.Ui] = 1.2, [Category.Cpu] = 1.0, [Category.Memory] = 1.0, [Category.Gc] = 0.8, [Category.Exceptions] = 0.8,
        [Category.Threads] = 0.8, [Category.Startup] = 0.6, [Category.Config] = 0.5, [Category.Data] = 0.5,
    };
    public const double CategoryCap = 60;

    public static double Penalty(Finding f)
    {
        var baseValue = f.Severity switch { Severity.Critical => 32.0, Severity.Warning => 16.0, Severity.Info => 2.0, _ => 0.0 };
        return baseValue * (0.6 + 0.4 * f.ImpactScore / 100.0) * (f.Confidence == Confidence.Suspected ? 0.75 : 1) * (f.GroupLeadId is null ? 1 : 0.5);
    }

    public static HealthScore Compute(IReadOnlyList<Finding> findings, IReadOnlySet<string> evaluated)
    {
        var cats = new List<CategoryScore>();
        double total = 0;
        foreach (var c in Category.All)
        {
            var mine = findings.Where(f => f.Category == c).ToList();
            var did = evaluated.Contains(c) || mine.Count > 0;
            if (!did) { cats.Add(new CategoryScore(c, null, 0, 0)); continue; }
            var cut = Math.Min(CategoryCap, Weights[c] * mine.Sum(Penalty));
            total += cut;
            cats.Add(new CategoryScore(c, (int)Math.Round(100 - cut), mine.Count(f => f.Severity == Severity.Critical), mine.Count(f => f.Severity == Severity.Warning)));
        }
        if (evaluated.Count == 0 && findings.Count == 0) return new HealthScore(null, "unknown", cats, Formula);
        var score = (int)Math.Round(Math.Max(0, 100 - total));
        var label = score >= 90 ? "healthy" : score >= 70 ? "attention" : "problems";
        return new HealthScore(score, label, cats, Formula);
    }
}

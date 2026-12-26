using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Events;
using ProfilerHost.Core.Heap;

namespace ProfilerHost.Core.Insights.Rules;

// ---------------------------------------------------------------- UI thread

/// <summary>Sorts a freeze into one cause so that no freeze is reported by two rules.</summary>
public static class FreezeClass
{
    public const string Sleep = "sleep", SyncOverAsync = "syncOverAsync", SyncIo = "syncIo", Layout = "layout", Gc = "gc", Generic = "generic";

    private static readonly string[] LayoutFrames = ["UIElement.Measure", "UIElement.Arrange", "LayoutManager.", "FrameworkElement.MeasureOverride", "FrameworkElement.ArrangeOverride", "Control.MeasureOverride", "Grid.MeasureOverride", "StackPanel.MeasureOverride"];

    public static string Of(FreezeRow f)
    {
        switch (f.Kind)
        {
            case "sleep": return Sleep;
            case "syncOverAsync": return SyncOverAsync;
            case "syncIo": return SyncIo;
            case "gc": return Gc;
        }
        if (f.Stack.Any(m => LayoutFrames.Any(l => (m.TypeName + "." + m.Name).Contains(l, StringComparison.Ordinal)))) return Layout;
        return Generic;
    }
}

public abstract class FreezeRule : Rule
{
    protected abstract string Class { get; }
    protected virtual double MinMs => T.UiBlockedMs;
    protected virtual string Conf => Confidence.Suspected;
    public override string Category => Insights.Category.Ui;
    protected override Need[] Needs => [Need.UiThread];
    protected override string Learn => "ui-thread";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var rows = i.Freezes.Where(f => FreezeClass.Of(f) == Class && f.DurationMs >= MinMs).OrderBy(f => f.StartMs).ToList();
        if (rows.Count == 0) return None;
        var longest = rows.OrderByDescending(f => f.DurationMs).ThenBy(f => f.StartMs).First();
        var total = rows.Sum(f => f.DurationMs);
        var culprits = rows.Where(f => f.Culprit is not null).GroupBy(f => f.Culprit!.MethodId)
            .OrderByDescending(g => g.Sum(f => f.DurationMs)).ThenBy(g => g.Key).Take(3).Select(g => g.First().Culprit).ToList();
        var range = new TimeRange(longest.StartMs, longest.StartMs + longest.DurationMs);
        var severity = longest.DurationMs >= T.UiBlockedCriticalMs ? Severity.Critical : Severity.Warning;
        return [Make(severity, Conf, Scale(longest.DurationMs, MinMs, 2000, 45, 85) + Math.Min(8, rows.Count),
            V(("count", rows.Count), ("times", rows.Count == 1 ? "1 time" : $"{rows.Count} times"), ("longest", Fmt.Ms(longest.DurationMs)), ("total", Fmt.Ms(total)), ("method", culprits.Count > 0 ? Name(culprits[0]) : "unknown code")),
            [E("Freezes", rows.Count.ToString(), null, $">= {Fmt.Ms(MinMs)} each"), E("Longest freeze (estimate from samples)", Fmt.Num(longest.DurationMs, 0), "ms", null, range),
             E("Total frozen time", Fmt.Num(total, 0), "ms"), E("Time resolution", Fmt.Num(longest.ResolutionMs, 1), "ms", null, null, true)],
            culprits.Select(Loc), range, new RelatedView("freezes", range, longest.Id.ToString()))];
    }
}

public sealed class UiBlockedRule : FreezeRule
{
    public override string Id => "ui.blocked";
    protected override string Class => FreezeClass.Generic;
}

public sealed class UiSyncOverAsyncRule : FreezeRule
{
    public override string Id => "ui.sync-over-async";
    protected override string Class => FreezeClass.SyncOverAsync;
}

public sealed class UiSleepRule : FreezeRule
{
    public override string Id => "ui.sleep";
    protected override string Class => FreezeClass.Sleep;
    protected override string Conf => Confidence.Estimated;
}

public sealed class UiSyncIoRule : FreezeRule
{
    public override string Id => "ui.sync-io";
    protected override string Class => FreezeClass.SyncIo;
    protected override double MinMs => T.UiSyncIoMs;
}

public sealed class UiLayoutHeavyRule : FreezeRule
{
    public override string Id => "ui.layout-heavy";
    protected override string Class => FreezeClass.Layout;
}

public sealed class HealthyUiRule : Rule
{
    public override string Id => "healthy.ui";
    public override string Category => Insights.Category.Ui;
    protected override Need[] Needs => [Need.UiThread];
    protected override string Learn => "ui-thread";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.FreezeInfo is not { } f || f.Freeze + f.Hang > 0 || i.Freezes.Any(x => x.DurationMs >= T.UiBlockedMs)) return None;
        return [Make(Severity.Good, Confidence.Estimated, 0, V(), [E("Freezes over 100 ms", "0")], null, null, new RelatedView("freezes"))];
    }
}

// ---------------------------------------------------------------- Exceptions

public sealed class ExceptionStormRule : Rule
{
    public override string Id => "exc.storm";
    public override string Category => Insights.Category.Exceptions;
    protected override string Learn => "exception";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var total = i.Exceptions?.Total ?? 0;
        var run = LongestRun(i.ExceptionsPerSec, v => v >= T.ExceptionsPerSecond);
        double seconds, peak;
        TimeRange? range = null;
        if (run is { } r && r.Seconds >= T.ExceptionStormSeconds) { seconds = r.Seconds; peak = r.Peak; range = new TimeRange(r.FromMs, r.ToMs); }
        else if (!i.ExceptionsPerSec.Any && total >= 100 && total / i.Seconds >= T.ExceptionsPerSecond) { seconds = i.Seconds; peak = total / i.Seconds; }
        else return None;
        var top = i.ExceptionGroups.FirstOrDefault();
        return [Make(Severity.Critical, Confidence.Measured, Scale(peak, T.ExceptionsPerSecond, 1000, 60, 90),
            V(("peak", Fmt.Num(peak, 0)), ("seconds", Fmt.Num(seconds, 0)), ("limit", Fmt.Num(T.ExceptionsPerSecond, 0)), ("total", Fmt.Int(total)), ("type", top?.TypeName ?? "various")),
            [E("Peak exceptions per second", Fmt.Num(peak, 0), "/s", $">= {T.ExceptionsPerSecond}/s for {T.ExceptionStormSeconds} s", range), E("Exceptions in total", Fmt.Int(total))],
            [Loc(top?.TopMethod)], range, new RelatedView("events", range))];
    }
}

public sealed class ExceptionRepeatedSiteRule : Rule
{
    public override string Id => "exc.repeated-site";
    public override string Category => Insights.Category.Exceptions;
    protected override string Learn => "exception";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var groups = i.ExceptionGroups.Where(g => g.Count >= T.ExceptionSiteCount).OrderByDescending(g => g.Count).ThenBy(g => g.TypeName, StringComparer.Ordinal).ToList();
        if (groups.Count == 0) return None;
        var top = groups[0];
        var range = new TimeRange(top.FirstMs, top.LastMs);
        return [Make(Severity.Warning, Confidence.Measured, Scale(top.Count, T.ExceptionSiteCount, 5000, 35, 65),
            V(("type", top.TypeName), ("count", Fmt.Int(top.Count)), ("method", Name(top.TopMethod)), ("message", string.IsNullOrWhiteSpace(top.Message) ? "(none)" : top.Message)),
            groups.Take(3).Select(g => E($"{g.TypeName} from {Name(g.TopMethod)}", Fmt.Int(g.Count), "times", $">= {T.ExceptionSiteCount}")).ToList(),
            [Loc(top.TopMethod)], range, new RelatedView("events", range))];
    }
}

public sealed class HealthyExceptionsRule : Rule
{
    public override string Id => "healthy.exceptions";
    public override string Category => Insights.Category.Exceptions;
    protected override string Learn => "exception";

    public override NotEvaluated? Check(InsightInput i) => i.Exceptions is null ? new NotEvaluated(Id, Category, "No exception data in this recording.", "find") : null;

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var total = i.Exceptions!.Total;
        if (total / i.Seconds >= T.HealthyExceptionsPerSecond) return None;
        return [Make(Severity.Good, Confidence.Measured, 0, V(("total", Fmt.Int(total)), ("duration", Fmt.Ms(i.DurationMs))), [E("Exceptions", Fmt.Int(total))], null, null, new RelatedView("events"))];
    }
}

// ---------------------------------------------------------------- Threads

public sealed class LockContentionRule : Rule
{
    public override string Id => "lock.contention";
    public override string Category => Insights.Category.Threads;
    protected override Need[] Needs => [Need.Contention];
    protected override string Learn => "contention";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.Locks is not { } l) return None;
        var share = l.TotalWaitMs / i.DurationMs * 100;
        if (share <= T.LockWaitWarnPercent) return None;
        var top = i.LockRows.FirstOrDefault();
        return [Make(Severity.Warning, Confidence.Measured, Scale(share, T.LockWaitWarnPercent, 50, 30, 70),
            V(("wait", Fmt.Ms(l.TotalWaitMs)), ("percent", Fmt.Pct(share)), ("count", Fmt.Int(l.Contentions)), ("method", Name(top?.Method))),
            [E("Total time threads waited for locks", Fmt.Num(l.TotalWaitMs, 0), "ms", $"> {T.LockWaitWarnPercent} % of the recording"), E("Waits", Fmt.Int(l.Contentions)),
             E("Longest single wait", top is null ? "unknown" : Fmt.Num(top.MaxWaitMs, 0), "ms")],
            [Loc(top?.Method)], null, new RelatedView("threads"))];
    }
}

public sealed class PoolStarvationRule : Rule
{
    public override string Id => "pool.starvation";
    public override string Category => Insights.Category.Threads;
    protected override Need[] Needs => [Need.Pool];
    protected override string Learn => "thread-pool";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.Starvation is not { Suspected: true } s) return None;
        TimeRange? range = s.FirstMs is { } f ? new TimeRange(f, Math.Min(i.DurationMs, f + 5000)) : null;
        return [Make(s.StarvationAdjustments > 0 ? Severity.Critical : Severity.Warning, Confidence.Suspected, s.StarvationAdjustments > 0 ? 75 : 55,
            V(("reason", s.Reason), ("threads", s.MaxWorkerThreads?.ToString() ?? "many"), ("queue", s.MaxQueueLength?.ToString() ?? "several")),
            [E("Starvation signals from the runtime", s.StarvationAdjustments.ToString()), E("Blocked-thread signals", s.BlockingAdjustments.ToString()),
             E("Most pool threads", s.MaxWorkerThreads?.ToString() ?? "unknown"), E("Longest queue", s.MaxQueueLength?.ToString() ?? "unknown")],
            [], range, new RelatedView("threads", range))];
    }
}

public sealed class HealthyLocksRule : Rule
{
    public override string Id => "healthy.locks";
    public override string Category => Insights.Category.Threads;
    protected override Need[] Needs => [Need.Contention];
    protected override string Learn => "contention";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var share = (i.Locks?.TotalWaitMs ?? 0) / i.DurationMs * 100;
        if (share >= T.HealthyLockPercent) return None;
        return [Make(Severity.Good, Confidence.Measured, 0, V(), [E("Time waiting for locks", Fmt.Num(share, 2), "%", $"< {T.HealthyLockPercent} %")], null, null, new RelatedView("threads"))];
    }
}

// ---------------------------------------------------------------- Startup

internal static class StartupMeasure
{
    /// <summary>How long the app needed before it could respond: the window thread's first busy stretch, else the time until Main.</summary>
    public static (double Ms, string Measure)? Of(InsightInput i)
    {
        if (i.FreezeInfo is { StartupBusyMs: > 0 } f) return (f.StartupBusyMs, "window thread busy from the start until its first idle moment");
        if (i.Startup?.TimeToMainMs is { } m) return (m, "from process start until Main began");
        return null;
    }
    public const string Missing = "The start of the app was not measured in this recording (the Startup profile starts the app for you).";
}

public sealed class StartSlowRule : Rule
{
    public override string Id => "start.slow";
    public override string Category => Insights.Category.Startup;
    protected override Need[] Needs => [Need.Startup];
    protected override string Learn => "startup";

    public override NotEvaluated? Check(InsightInput i) => base.Check(i) ?? (StartupMeasure.Of(i) is null ? new NotEvaluated(Id, Category, StartupMeasure.Missing, "startup") : null);

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (StartupMeasure.Of(i) is not { } m || m.Ms < T.SlowStartMs) return None;
        var s = i.Startup!;
        var range = new TimeRange(0, m.Ms);
        return [Make(Severity.Warning, Confidence.Estimated, Scale(m.Ms, T.SlowStartMs, 10_000, 35, 65), V(("time", Fmt.Ms(m.Ms)), ("measure", m.Measure)),
            [E("Time until ready", Fmt.Num(m.Ms, 0), "ms", $">= {T.SlowStartMs} ms", range), E("Compiling code (JIT)", s.JitTotalMs is { } j ? Fmt.Num(j, 0) : "unknown", "ms"),
             E("Assemblies loaded", s.AssembliesLoaded.ToString(), null, null, null, true)], [], range, new RelatedView("overview", range))];
    }
}

public sealed class StartJitRule : Rule
{
    public override string Id => "start.jit";
    public override string Category => Insights.Category.Startup;
    protected override Need[] Needs => [Need.Startup];
    protected override string Learn => "jit";

    public override NotEvaluated? Check(InsightInput i) => base.Check(i) ?? (StartupMeasure.Of(i) is null ? new NotEvaluated(Id, Category, StartupMeasure.Missing, "startup") : null);

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (StartupMeasure.Of(i) is not { } m || i.Startup is not { JitTotalMs: { } jit } s) return None;
        var share = jit / m.Ms * 100;
        if (jit < T.JitMinMs || share < T.JitSharePercent) return None;
        return [Make(Severity.Info, Confidence.Estimated, Scale(share, T.JitSharePercent, 70, 15, 35),
            V(("percent", Fmt.Pct(share)), ("methods", Fmt.Int(s.JittedMethods)), ("jit", Fmt.Ms(jit)), ("startup", Fmt.Ms(m.Ms)),
              ("precompiled", s.PrecompiledPercent is { } p ? $"{Fmt.Pct(p)} of the methods were already compiled (ReadyToRun)." : "")),
            [E("Time compiling code", Fmt.Num(jit, 0), "ms", $">= {T.JitMinMs} ms and {T.JitSharePercent} % of start"), E("Methods compiled", Fmt.Int(s.JittedMethods))],
            [], null, new RelatedView("overview"))];
    }
}

// ---------------------------------------------------------------- Configuration

public sealed class DebugBuildRule : Rule
{
    public override string Id => "build.debug";
    public override string Category => Insights.Category.Config;
    protected override string Learn => "debug-build";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i) =>
        string.Equals(i.Configuration, "Debug", StringComparison.OrdinalIgnoreCase)
            ? [Make(Severity.Warning, Confidence.Measured, 40, V(), [E("Build configuration", "Debug")], [], null, new RelatedView("overview"))]
            : None;
}

public sealed class ServerGcRule : Rule
{
    public override string Id => "gc.server-on-desktop";
    public override string Category => Insights.Category.Config;
    protected override string Learn => "server-gc";

    public override NotEvaluated? Check(InsightInput i) =>
        i.IsDesktopApp && i.ServerGc is null ? new NotEvaluated(Id, Category, "The garbage collector mode of the app could not be read from its settings.", null) : null;

    public override IReadOnlyList<Finding> Evaluate(InsightInput i) =>
        i is { IsDesktopApp: true, ServerGc: true }
            ? [Make(Severity.Warning, Confidence.Measured, 45, V(), [E("System.GC.Server", "true", null, "false for desktop apps")], [], null, new RelatedView("gc"))]
            : None;
}

// ---------------------------------------------------------------- Data quality

public sealed class DataLostRule : Rule
{
    public override string Id => "data.lost";
    public override string Category => Insights.Category.Data;
    protected override string Learn => "lost-events";

    public static double Ratio(InsightInput i) => i.LostEvents <= 0 ? 0 : (double)i.LostEvents / (i.LostEvents + Math.Max(1, i.EventsSeen));

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.LostEvents <= 0) return None;
        var ratio = Ratio(i);
        var sev = ratio > T.MaxLostRatio ? Severity.Critical : ratio >= 0.005 ? Severity.Warning : Severity.Info;
        return [Make(sev, Confidence.Measured, sev == Severity.Critical ? 70 : sev == Severity.Warning ? 35 : 10, V(("count", Fmt.Int(i.LostEvents)), ("percent", Fmt.Pct(ratio * 100))),
            [E("Lost events", Fmt.Int(i.LostEvents), null, $"> {T.MaxLostRatio * 100:0} % hides all other results"), E("Share of all events", Fmt.Num(ratio * 100, 2), "%")], [], null, new RelatedView("overview"))];
    }
}

public sealed class DataTruncatedRule : Rule
{
    public override string Id => "data.truncated";
    public override string Category => Insights.Category.Data;
    protected override string Learn => "lost-events";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i) =>
        i.Truncated || i.Partial
            ? [Make(Severity.Warning, Confidence.Measured, 30, V(("reason", i.Truncated ? "it hit a size limit" : "it was cut short")), [E("Recording complete", "no")], [], null, new RelatedView("overview"))]
            : None;
}

public sealed class DataShortRule : Rule
{
    public override string Id => "data.short";
    public override string Category => Insights.Category.Data;
    protected override string Learn => "sampling";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i) =>
        i.DurationMs < T.MinDurationMs
            ? [Make(Severity.Info, Confidence.Measured, 20, V(("duration", Fmt.Ms(i.DurationMs))), [E("Recording length", Fmt.Num(i.DurationMs, 0), "ms", $">= {T.MinDurationMs} ms")], [], null, new RelatedView("overview"))]
            : None;
}

public sealed class DataPartialSnapshotRule : Rule
{
    public override string Id => "data.partial-snapshot";
    public override string Category => Insights.Category.Data;
    protected override string Learn => "heap-snapshot";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i) =>
        i.HeapPartial ? [Make(Severity.Info, Confidence.Measured, 20, V(), [E("Snapshot complete", "no")], [], null, new RelatedView("memory"))] : None;
}

// ---------------------------------------------------------------- Leaks and WPF heuristics (from the heap analysis of Agent 06)

/// <summary>Turns the heap analysis's own findings (already worded for beginners) into insight findings. Always "Suspected".</summary>
public abstract class HeapMapRule : Rule
{
    protected abstract string[] Sources { get; }
    public override string Category => Insights.Category.Memory;
    protected override Need[] Needs => [Need.Snapshot];
    protected override string Learn => "leak";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var found = new List<Finding>();
        foreach (var h in (i.HeapFindings ?? []).Where(x => Sources.Contains(x.RuleId)).OrderBy(x => x.RuleId, StringComparer.Ordinal).ThenBy(x => x.Title, StringComparer.Ordinal))
        {
            var sev = h.Severity is "high" or "critical" ? Severity.Critical : h.Severity == "warning" ? Severity.Warning : Severity.Info;
            var type = h.Evidence.FirstOrDefault()?.Type ?? "";
            found.Add(new Finding
            {
                Id = $"{Id}:{type}", RuleId = Id, Category = Category, Severity = sev, Confidence = Confidence.Suspected,
                Title = h.Title, WhatHappened = h.WhatHappened, WhyItMatters = h.WhyItMatters, HowToFix = h.HowToFix,
                CodeAfter = string.IsNullOrWhiteSpace(h.CodeExample) ? null : h.CodeExample,
                Evidence = h.Evidence.Select(e => new Evidence(e.Type, $"{Fmt.Int(e.Count)} objects, {Fmt.Bytes(e.Bytes)}", null, null, null, false)).ToList(),
                Locations = type.Length == 0 ? [] : [new CodeLocation(null, type, null, null)],
                LearnMoreKey = Learn, ImpactScore = sev == Severity.Critical ? 70 : sev == Severity.Warning ? 50 : 20,
                RelatedView = new RelatedView("memory", null, type.Length == 0 ? null : type),
            });
        }
        return found;
    }
}

public sealed class LeakEventHandlerRule : HeapMapRule
{
    public override string Id => "leak.event-handler";
    protected override string[] Sources => ["wpf.event-handler", "wpf.add-value-changed"];
}

public sealed class LeakDispatcherTimerRule : HeapMapRule
{
    public override string Id => "leak.dispatcher-timer";
    protected override string[] Sources => ["wpf.timer"];
}

public sealed class LeakStaticRule : HeapMapRule
{
    public override string Id => "leak.static";
    protected override string[] Sources => ["wpf.static-reference", "wpf.large-collection"];
}

public sealed class LeakWindowRule : HeapMapRule
{
    public override string Id => "leak.window";
    protected override string[] Sources => ["wpf.windows-not-released"];
}

public sealed class LeakWpfOtherRule : HeapMapRule
{
    public override string Id => "leak.wpf-other";
    protected override string[] Sources => ["wpf.collection-view", "wpf.large-images"];
}

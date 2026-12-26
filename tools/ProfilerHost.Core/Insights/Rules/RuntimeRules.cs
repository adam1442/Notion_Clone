using ProfilerHost.Core.Analysis.Cpu;

namespace ProfilerHost.Core.Insights.Rules;

// ---------------------------------------------------------------- CPU

public sealed class CpuHotSpotRule : Rule
{
    public override string Id => "cpu.hot-spot";
    public override string Category => Insights.Category.Cpu;
    protected override Need[] Needs => [Need.Samples];
    protected override string Learn => "hot-path";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var row = i.HotSpots.Where(h => h.Method.IsUserCode && h.WaitSamples * 2 < Math.Max(1, h.ExclusiveSamples))
            .OrderByDescending(h => h.PercentSelf).ThenBy(h => h.MethodId).FirstOrDefault();
        if (row is null || row.PercentSelf < T.HotSpotSelfPercent) return None;
        var name = Name(row.Method);
        return [Make(Severity.Warning, Confidence.Estimated, Scale(row.PercentSelf, T.HotSpotSelfPercent, 90, 40, 80),
            V(("method", name), ("percent", Fmt.Pct(row.PercentSelf)), ("ms", Fmt.Ms(row.ExclusiveMs))),
            [E("Share of running samples", Fmt.Num(row.PercentSelf), "%", $">= {T.HotSpotSelfPercent} %"), E("Time in this method (wall-clock sample time)", Fmt.Num(row.ExclusiveMs, 0), "ms"),
             E("Samples", row.ExclusiveSamples.ToString(), null, null, null, true)],
            [Loc(row.Method)], null, new RelatedView("cpu", null, row.MethodId.ToString()))];
    }
}

public sealed class CpuBusyIdleRule : Rule
{
    public override string Id => "cpu.busy-idle";
    public override string Category => Insights.Category.Cpu;
    protected override Need[] Needs => [Need.Samples, Need.UiThread, Need.Counters];
    protected override string Learn => "cpu-usage";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var run = LongestRun(i.CpuPercent, v => v >= T.BusyIdleCpuPercent);
        if (run is not { } r || r.Seconds < T.BusyIdleSeconds) return None;
        var ui = i.Threads.Where(t => t.IsUi).OrderByDescending(t => t.Samples).First();
        if (ui.RunningPercent > (1 - T.UiIdleShare) * 100) return None;
        if (i.FreezeInfo is { } f && f.Freeze + f.Hang > 0) return None;
        var hot = i.HotSpots.FirstOrDefault(h => h.Method.IsUserCode);
        var range = new TimeRange(r.FromMs, r.ToMs);
        return [Make(Severity.Warning, Confidence.Suspected, Scale(r.Seconds, T.BusyIdleSeconds, 30, 35, 60),
            V(("seconds", Fmt.Num(r.Seconds, 0)), ("percent", Fmt.Pct(T.BusyIdleCpuPercent))),
            [E("CPU usage (peak in that stretch)", Fmt.Num(r.Peak, 0), "%", $">= {T.BusyIdleCpuPercent} % for {T.BusyIdleSeconds} s", range), E("Window thread running", Fmt.Num(ui.RunningPercent), "%")],
            [Loc(hot?.Method)], range, new RelatedView("cpu", range))];
    }
}

public sealed class WaitMostlyRule : Rule
{
    public override string Id => "wait.mostly";
    public override string Category => Insights.Category.Cpu;
    protected override Need[] Needs => [Need.Samples];
    protected override string Learn => "wall-clock";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var main = i.Threads.Where(t => !t.IsUi && string.Equals(t.Role, "main", StringComparison.OrdinalIgnoreCase) && t.Samples >= 50)
            .OrderByDescending(t => t.Samples).FirstOrDefault();
        if (main is null || main.WaitingPercent < T.WaitMostlyPercent) return None;
        return [Make(Severity.Info, Confidence.Estimated, Scale(main.WaitingPercent, T.WaitMostlyPercent, 100, 10, 25),
            V(("percent", Fmt.Pct(main.WaitingPercent))),
            [E("Main thread samples that were waiting", Fmt.Num(main.WaitingPercent), "%", $">= {T.WaitMostlyPercent} %")], [], null, new RelatedView("cpu"))];
    }
}

public sealed class HealthyCpuRule : Rule
{
    public override string Id => "healthy.cpu";
    public override string Category => Insights.Category.Cpu;
    protected override Need[] Needs => [Need.Samples];
    protected override string Learn => "hot-path";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.HotSpots.Count == 0) return None;
        var top = i.HotSpots.Where(h => h.Method.IsUserCode).Select(h => h.PercentSelf).DefaultIfEmpty(0).Max();
        if (top >= T.HotSpotSelfPercent) return None;
        return [Make(Severity.Good, Confidence.Estimated, 0, V(("percent", Fmt.Pct(top))), [E("Biggest share of one of your methods", Fmt.Num(top), "%", $"< {T.HotSpotSelfPercent} %")], null, null, new RelatedView("cpu"))];
    }
}

// ---------------------------------------------------------------- Allocations and GC

public sealed class AllocHighRateRule : Rule
{
    public override string Id => "alloc.high-rate";
    public override string Category => Insights.Category.Gc;
    protected override Need[] Needs => [Need.Alloc];
    protected override string Learn => "allocation";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var run = LongestRun(i.AllocBytesPerSec, v => v >= T.AllocHighBytesPerSec);
        if (run is not { } r || r.Seconds < T.AllocHighSeconds) return None;
        var top = i.AllocTypes.FirstOrDefault();
        var range = new TimeRange(r.FromMs, r.ToMs);
        return [Make(Severity.Warning, Confidence.Estimated, Scale(r.Peak, T.AllocHighBytesPerSec, 1024.0 * 1024 * 1024, 35, 70),
            V(("seconds", Fmt.Num(r.Seconds, 0)), ("limit", Fmt.Bytes(T.AllocHighBytesPerSec)), ("rate", Fmt.Bytes(r.Peak)), ("type", top?.TypeName ?? "various types")),
            [E("Peak allocation rate (estimate)", Fmt.Bytes(r.Peak), "/s", $">= {Fmt.Bytes(T.AllocHighBytesPerSec)}/s for {T.AllocHighSeconds} s", range),
             E("Most allocated type", top is null ? "unknown" : $"{top.TypeName} ({Fmt.Pct(top.Percent)})")],
            [Loc(top?.TopMethod)], range, new RelatedView("memory", range, top?.TypeName))];
    }
}

public sealed class GcGen0StormRule : Rule
{
    public override string Id => "gc.gen0-storm";
    public override string Category => Insights.Category.Gc;
    protected override string Learn => "generation";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.Gc is not { } gc) return None;
        var rate = gc.Gen0 / i.Seconds;
        if (gc.Gen0 < T.Gen0MinCount || rate < T.Gen0PerSecond) return None;
        return [Make(Severity.Warning, Confidence.Measured, Scale(rate, T.Gen0PerSecond, 50, 25, 55),
            V(("count", gc.Gen0), ("rate", Fmt.Num(rate, 0))),
            [E("Generation 0 collections", gc.Gen0.ToString(), null, $">= {T.Gen0MinCount}"), E("Per second", Fmt.Num(rate), "/s", $">= {T.Gen0PerSecond}/s")],
            [], null, new RelatedView("gc"))];
    }
}

public sealed class GcFrequentGen2Rule : Rule
{
    public override string Id => "gc.frequent-gen2";
    public override string Category => Insights.Category.Gc;
    protected override string Learn => "generation";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.Gc is not { } gc) return None;
        var count = i.Gcs.Count > 0 ? i.Gcs.Count(g => g.Generation == 2 && !string.Equals(g.Reason, "Induced", StringComparison.OrdinalIgnoreCase)) : Math.Max(0, gc.Gen2 - gc.Induced);
        var rate = count / i.Seconds;
        if (count < T.Gen2MinCount || rate < T.Gen2PerSecond) return None;
        return [Make(rate >= 0.5 ? Severity.Critical : Severity.Warning, Confidence.Measured, Scale(rate, T.Gen2PerSecond, 1, 40, 80),
            V(("count", count), ("every", Fmt.Num(1 / rate, 1))),
            [E("Full collections (generation 2)", count.ToString(), null, $">= {T.Gen2MinCount}"), E("Per second", Fmt.Num(rate, 2), "/s", $">= {T.Gen2PerSecond}/s")],
            [], null, new RelatedView("gc"))];
    }
}

public sealed class GcLohChurnRule : Rule
{
    public override string Id => "gc.loh-churn";
    public override string Category => Insights.Category.Gc;
    protected override string Learn => "loh";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var bytes = (double)i.LargeAllocs.Sum(a => a.ObjectBytes);
        var rate = bytes / i.Seconds;
        var byAlloc = i.LargeAllocs.Count >= T.LohMinLargeObjects && rate >= T.LohBytesPerSec;
        var lohGen2 = i.Gcs.Count(g => g.Generation == 2 && string.Equals(g.Reason, "AllocLarge", StringComparison.OrdinalIgnoreCase));
        var byGc = lohGen2 >= T.Gen2MinCount && lohGen2 / i.Seconds >= T.Gen2PerSecond;
        if (!byAlloc && !byGc) return None;
        var top = i.LargeAllocs.GroupBy(a => a.Method?.MethodId).OrderByDescending(g => g.Sum(a => a.ObjectBytes)).FirstOrDefault()?.First().Method;
        var ev = new List<Evidence>();
        if (byAlloc) ev.Add(E("Large objects (estimate)", $"{i.LargeAllocs.Count} / {Fmt.Bytes(bytes)}", null, $">= {T.LohMinLargeObjects} and >= {Fmt.Bytes(T.LohBytesPerSec)}/s"));
        if (byGc) ev.Add(E("Full collections caused by large objects", lohGen2.ToString(), null, $">= {T.Gen2MinCount}"));
        return [Make(Severity.Warning, byAlloc ? Confidence.Estimated : Confidence.Measured, Scale(Math.Max(rate, lohGen2 * 5e6), T.LohBytesPerSec, 200e6, 30, 65),
            V(("count", byAlloc ? i.LargeAllocs.Count : lohGen2), ("size", Fmt.Bytes(bytes)), ("rate", Fmt.Bytes(rate))), ev, [Loc(top)], null, new RelatedView("memory", null, null))];
    }
}

public sealed class GcLongPauseRule : Rule
{
    public override string Id => "gc.long-pause";
    public override string Category => Insights.Category.Gc;
    protected override string Learn => "gc-pause";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.Gc is not { } gc) return None;
        var worst = i.Gcs.OrderByDescending(g => g.PauseMs).ThenBy(g => g.StartMs).FirstOrDefault();
        var max = worst?.PauseMs ?? gc.MaxPauseMs;
        if (max < T.LongPauseMs) return None;
        var many = i.Gcs.Count(g => g.PauseMs >= T.LongPauseMs);
        var range = worst is null ? null : new TimeRange(worst.StartMs, worst.StartMs + Math.Max(worst.PauseMs, 1));
        return [Make(max >= T.CriticalPauseMs ? Severity.Critical : Severity.Warning, Confidence.Measured, Scale(max, T.LongPauseMs, 1000, 35, 80),
            V(("pause", Fmt.Ms(max)), ("gen", worst?.Generation.ToString() ?? "?"), ("reason", worst?.Reason ?? "unknown"), ("others", many > 1 ? $"{many} collections paused for more than {Fmt.Ms(T.LongPauseMs)}." : "")),
            [E("Longest pause", Fmt.Num(max, 0), "ms", $">= {T.LongPauseMs} ms", range), E("Pauses over the limit", many.ToString())],
            [], range, new RelatedView("gc", range))];
    }
}

public sealed class GcTimeShareRule : Rule
{
    public override string Id => "gc.time-share";
    public override string Category => Insights.Category.Gc;
    protected override string Learn => "gc";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.Gc is not { } gc || gc.TimeInGcPercent <= T.GcShareWarnPercent) return None;
        return [Make(gc.TimeInGcPercent >= T.GcShareCriticalPercent ? Severity.Critical : Severity.Warning, Confidence.Measured,
            Scale(gc.TimeInGcPercent, T.GcShareWarnPercent, 50, 40, 85),
            V(("percent", Fmt.Pct(gc.TimeInGcPercent)), ("pause", Fmt.Ms(gc.TotalPauseMs)), ("duration", Fmt.Ms(i.DurationMs)), ("count", gc.Count)),
            [E("Time paused by garbage collection", Fmt.Num(gc.TimeInGcPercent), "%", $"> {T.GcShareWarnPercent} %"), E("Collections", gc.Count.ToString())],
            [], null, new RelatedView("gc"))];
    }
}

public sealed class GcExplicitRule : Rule
{
    public override string Id => "gc.explicit";
    public override string Category => Insights.Category.Gc;
    protected override string Learn => "gc";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.Gc is not { } gc || gc.Induced <= T.InducedGcMax) return None;
        return [Make(Severity.Warning, Confidence.Measured, Scale(gc.Induced, T.InducedGcMax, 30, 25, 50), V(("count", gc.Induced)),
            [E("Forced collections", gc.Induced.ToString(), null, $"> {T.InducedGcMax}")], [], null, new RelatedView("gc"))];
    }
}

public sealed class HealthyGcRule : Rule
{
    public override string Id => "healthy.gc";
    public override string Category => Insights.Category.Gc;
    protected override string Learn => "gc";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.Gc is not { } gc || gc.TimeInGcPercent >= T.HealthyGcSharePercent || gc.MaxPauseMs >= T.HealthyGcPauseMs) return None;
        return [Make(Severity.Good, Confidence.Measured, 0, V(("percent", Fmt.Pct(gc.TimeInGcPercent)), ("pause", Fmt.Ms(gc.MaxPauseMs))),
            [E("Time in garbage collection", Fmt.Num(gc.TimeInGcPercent), "%", $"< {T.HealthyGcSharePercent} %"), E("Longest pause", Fmt.Num(gc.MaxPauseMs, 0), "ms", $"< {T.HealthyGcPauseMs} ms")], null, null, new RelatedView("gc"))];
    }
}

// ---------------------------------------------------------------- Memory

public sealed class MonotonicGrowthRule : Rule
{
    public override string Id => "mem.monotonic-growth";
    public override string Category => Insights.Category.Memory;
    protected override string Learn => "leak";
    internal const string NeedText = "Needs at least two full garbage collections (generation 2) to see a trend. Record longer, or take two snapshots (Memory page).";

    public override NotEvaluated? Check(InsightInput i) => Gen2Trend(i).Count >= 2 ? null : new NotEvaluated(Id, Category, NeedText, "memory");

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var p = Gen2Trend(i);
        if (p.Count < 2) return None;
        for (var k = 1; k < p.Count; k++) if (p[k].Bytes < p[k - 1].Bytes * 0.98) return None;
        var first = p[0].Bytes;
        var last = p[^1].Bytes;
        var ratio = (double)last / first;
        var rises = Enumerable.Range(1, p.Count - 1).Count(k => p[k].Bytes > p[k - 1].Bytes * 1.01);
        if (ratio < T.GrowthMinRatio || last - first < T.GrowthMinBytes || rises < Math.Min(T.GrowthMinGen2, p.Count - 1)) return None;
        var range = new TimeRange(p[0].TimeMs, p[^1].TimeMs);
        return [Make(ratio >= 2 && p.Count >= 4 ? Severity.Critical : Severity.Warning, Confidence.Suspected, Scale(ratio, T.GrowthMinRatio, 3, 35, 75),
            V(("points", p.Count), ("from", Fmt.Bytes(first)), ("to", Fmt.Bytes(last)), ("percent", Fmt.Pct((ratio - 1) * 100))),
            [E("Memory in use after full collections", $"{Fmt.Bytes(first)} → {Fmt.Bytes(last)}", null, $">= +{(T.GrowthMinRatio - 1) * 100:0} % and {Fmt.Bytes(T.GrowthMinBytes)}", range), E("Full collections compared", p.Count.ToString())],
            [], range, new RelatedView("memory", range))];
    }
}

public sealed class HealthyMemoryRule : Rule
{
    public override string Id => "healthy.memory";
    public override string Category => Insights.Category.Memory;
    protected override string Learn => "gc";

    public override NotEvaluated? Check(InsightInput i) => Gen2Trend(i).Count >= 2 ? null : new NotEvaluated(Id, Category, MonotonicGrowthRule.NeedText, "memory");

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var p = Gen2Trend(i);
        if (p.Count < 2) return None;
        var min = p.Min(x => x.Bytes);
        var max = p.Max(x => x.Bytes);
        var stable = (double)(max - min) <= T.HealthyMemoryBand * max || max - min < T.GrowthMinBytes;
        if (!stable) return None;
        return [Make(Severity.Good, Confidence.Measured, 0, V(("min", Fmt.Bytes(min)), ("max", Fmt.Bytes(max))),
            [E("Memory in use after full collections", $"{Fmt.Bytes(min)} – {Fmt.Bytes(max)}")], null, null, new RelatedView("memory"))];
    }
}

public sealed class NativeGapRule : Rule
{
    public override string Id => "mem.native-gap";
    public override string Category => Insights.Category.Memory;
    protected override Need[] Needs => [Need.Counters];
    protected override string Learn => "native-memory";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var ws = i.WorkingSet;
        var best = -1;
        for (var k = 0; k < ws.V.Length; k++)
            if (!double.IsNaN(ws.V[k]) && (best < 0 || ws.V[k] > ws.V[best])) best = k;
        if (best < 0 || best >= i.GcHeap.V.Length) return None;
        double wsv = ws.V[best], heap = i.GcHeap.V[best];
        if (double.IsNaN(heap) || heap <= 0) return None;
        if (wsv < T.NativeGapMinBytes || wsv < T.NativeGapRatio * heap) return None;
        return [Make(Severity.Info, Confidence.Estimated, Scale(wsv - heap, T.NativeGapMinBytes, 2e9, 15, 40),
            V(("ws", Fmt.Bytes(wsv)), ("heap", Fmt.Bytes(heap)), ("gap", Fmt.Bytes(wsv - heap))),
            [E("Memory in RAM (working set)", Fmt.Bytes(wsv), null, $"> {Fmt.Bytes(T.NativeGapMinBytes)}"), E("Managed (.NET) heap", Fmt.Bytes(heap), null, $"working set > {T.NativeGapRatio}x heap")],
            [], null, new RelatedView("overview"))];
    }
}

public sealed class LargeTypeRule : Rule
{
    public override string Id => "mem.large-type";
    public override string Category => Insights.Category.Memory;
    protected override Need[] Needs => [Need.Snapshot];
    protected override string Learn => "retained-size";

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        var t = i.TopTypes.Where(x => x.IsUserType && x.Percent >= T.LargeTypePercent).OrderByDescending(x => x.Percent).FirstOrDefault();
        if (t is null) return None;
        return [Make(Severity.Info, Confidence.Measured, Scale(t.Percent, T.LargeTypePercent, 80, 15, 35),
            V(("type", t.Type), ("percent", Fmt.Pct(t.Percent)), ("size", Fmt.Bytes(t.Bytes))),
            [E("Share of the snapshot", Fmt.Num(t.Percent), "%", $">= {T.LargeTypePercent} %")],
            [new CodeLocation(null, t.Type, null, null)], null, new RelatedView("memory", null, t.Type), key: t.Type)];
    }
}

public sealed class DuplicateStringsRule : Rule
{
    public override string Id => "mem.duplicate-strings";
    public override string Category => Insights.Category.Memory;
    protected override Need[] Needs => [Need.Snapshot];
    protected override string Learn => "allocation";
    public const long MinBytes = 10L * 1024 * 1024;

    public override IReadOnlyList<Finding> Evaluate(InsightInput i)
    {
        if (i.DuplicateStringBytes is not { } wasted || wasted < MinBytes) return None;
        return [Make(Severity.Info, Confidence.Estimated, Scale(wasted, MinBytes, 200e6, 12, 35), V(("size", Fmt.Bytes(wasted))),
            [E("Memory wasted by repeated text (at least)", Fmt.Bytes(wasted), null, $">= {Fmt.Bytes(MinBytes)}")], [], null, new RelatedView("memory"))];
    }
}

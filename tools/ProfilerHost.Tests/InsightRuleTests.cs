using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Events;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Insights;
using ProfilerHost.Core.Protocol;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>Hand-made inputs for the insight rules. `Healthy()` is a recording in which every check passes; each case bends one thing.</summary>
public static class Inputs
{
    public static MethodDto M(string name, string type, int id = 1, bool user = true) =>
        new(id, name, type, "App", "App", null, user, user ? "C:/app/" + type + ".cs" : null, user ? 10 + id : null, name, false, null);

    public static GcInfo GcOf(int g0 = 8, int g1 = 1, int g2 = 2, int induced = 0, double pct = 0.5, double max = 20, double total = 60) =>
        new(g0 + g1 + g2, g0, g1, g2, induced, total, 3, 10, max, pct, null, null, []);

    public static GcRecord Gc2(double at, long after, double pause = 12, string reason = "AllocSmall") =>
        new() { Index = (long)at, Generation = 2, Reason = reason, StartMs = at, DurationMs = pause, PauseMs = pause, HeapAfterBytes = after };

    public static ThreadListRow Thread(int id, string role, bool ui, long samples, double running, double waiting) =>
        new(id, null, role, ui, false, 0, 30_000, samples, running, waiting, 0, 0, 0);

    public static HotSpotRow Hot(double self, string name = "Crunch", string type = "App.Worker", int id = 5) =>
        new(id, id, M(name, type, id), 1000, (long)(self * 10), 1000, self * 100, "wall", 0, 0, 100, self);

    public static FreezeRow Freeze(double ms, string kind = "busy", double start = 4000, IReadOnlyList<MethodDto>? stack = null, MethodDto? culprit = null) =>
        new(1, start, ms, 1, 1, FreezeDetector.Severity(ms), kind, "high", true, false, culprit ?? M("OnClick", "App.MainWindow", 7), "C:/app/MainWindow.cs", 17, null, stack ?? [], 10, 0, 0);

    public static Bucketed Flat(double v, int n = 30) => new(1000, Enumerable.Repeat(v, n).ToArray());

    public static Bucketed Spike(double high, int count, int at = 5, int n = 30) =>
        new(1000, Enumerable.Range(0, n).Select(k => k >= at && k < at + count ? high : 0.0).ToArray());

    public static InsightInput Healthy(Action<InsightInput>? tweak = null)
    {
        var i = new InsightInput
        {
            SessionId = "s1", Profile = "full", DurationMs = 30_000, Configuration = "Release", RuntimeVersion = "8.0.11", Arch = "x64", Tfm = "net8.0-windows",
            ServerGc = false, IsDesktopApp = true, HasSamples = true,
            Gc = GcOf(), Gcs = [Gc2(8000, 50_000_000), Gc2(20_000, 51_000_000)],
            Alloc = new AllocInfo("allocationTick", true, 100_000_000, 20, 3e6, false), AllocTypes = [new AllocTypeRow(1, "System.String", 50_000_000, 1000, 10, 50, true, M("Build", "App.Report", 9))],
            AllocBytesPerSec = Flat(5e6),
            Exceptions = new ExceptionInfo(3, 3, 1, true, false),
            ExceptionGroups = [new ExceptionGroupRow(1, "System.FormatException", "bad", 3, 1000, 2000, M("Parse", "App.Parser", 3), null, null)],
            Locks = new LockInfo(2, 10, [], false), Starvation = new Starvation(false, 0, 0, 8, 1, null, "No sign of starvation in this recording."),
            Threads = [Thread(1, "ui", true, 3000, 3, 90), Thread(2, "other", false, 800, 40, 50)],
            Startup = new StartupInfo(400, 1000, 120, 1000, 5000, 83, 30, 40, []),
            FreezeInfo = new FreezeInfo(100, 0, 0, 0, 500, [1]), Freezes = [],
            Cpu = new CpuSummary("all", 30_000, 3000, 800, 2000, 0, 0, 0, 10, 30_000, [], false), HotSpots = [Hot(12)],
            CpuPercent = Flat(5), WorkingSet = Flat(200e6), GcHeap = Flat(50e6),
            LostEvents = 0, EventsSeen = 100_000,
        };
        tweak?.Invoke(i);
        return i;
    }

    public static InsightInput With(Action<InsightInput> tweak) => Healthy(tweak);

    public static HeapFinding Heap(string rule, string type = "App.Views.PanelView", string severity = "warning") =>
        new(rule, $"Suspected: {type}", severity, "medium", true, [new FindingEvidence(type, 120, 4_000_000, null, ["static App.Cache"], null)],
            "What happened.", "Why it matters.", "How to fix.", "// fix()", null, "");
}

public sealed class InsightRuleTests
{
    private static readonly IReadOnlyDictionary<string, (Func<InsightInput> Fire, Func<InsightInput> Quiet)> Cases = new Dictionary<string, (Func<InsightInput>, Func<InsightInput>)>
    {
        ["cpu.hot-spot"] = (() => Inputs.With(i => i.HotSpots = [Inputs.Hot(35)]), () => Inputs.With(i => i.HotSpots = [Inputs.Hot(29.9)])),
        ["cpu.busy-idle"] = (() => Inputs.With(i => { i.CpuPercent = Inputs.Flat(40); i.Threads = [Inputs.Thread(1, "ui", true, 3000, 2, 95)]; }),
            () => Inputs.With(i => { i.CpuPercent = Inputs.Flat(40); i.Threads = [Inputs.Thread(1, "ui", true, 3000, 50, 40)]; })),
        ["wait.mostly"] = (() => Inputs.With(i => i.Threads = [.. i.Threads, Inputs.Thread(9, "main", false, 500, 5, 90)]), () => Inputs.With(i => i.Threads = [.. i.Threads, Inputs.Thread(9, "main", false, 500, 25, 70)])),
        ["healthy.cpu"] = (() => Inputs.Healthy(), () => Inputs.With(i => i.HotSpots = [Inputs.Hot(40)])),
        ["alloc.high-rate"] = (() => Inputs.With(i => i.AllocBytesPerSec = Inputs.Spike(150e6, 2)), () => Inputs.With(i => i.AllocBytesPerSec = Inputs.Spike(150e6, 1))),
        ["gc.gen0-storm"] = (() => Inputs.With(i => i.Gc = Inputs.GcOf(g0: 400)), () => Inputs.With(i => i.Gc = Inputs.GcOf(g0: 200))),
        ["gc.frequent-gen2"] = (() => Inputs.With(i => { i.Gcs = Enumerable.Range(1, 6).Select(k => Inputs.Gc2(k * 4000, 50_000_000)).ToList(); i.Gc = Inputs.GcOf(g2: 6); }),
            () => Inputs.With(i => { i.Gcs = Enumerable.Range(1, 2).Select(k => Inputs.Gc2(k * 4000, 50_000_000)).ToList(); i.Gc = Inputs.GcOf(g2: 2); })),
        ["gc.loh-churn"] = (() => Inputs.With(i => i.LargeAllocs = Enumerable.Range(1, 40).Select(k => new LargeAllocRow(k, k * 500, "System.Byte[]", 20_000_000, 1, Inputs.M("Read", "App.Io", 4))).ToList()),
            () => Inputs.With(i => i.LargeAllocs = Enumerable.Range(1, 5).Select(k => new LargeAllocRow(k, k * 500, "System.Byte[]", 20_000_000, 1, null)).ToList())),
        ["gc.long-pause"] = (() => Inputs.With(i => { i.Gcs = [Inputs.Gc2(9000, 50_000_000, 250)]; i.Gc = Inputs.GcOf(max: 250); }), () => Inputs.With(i => { i.Gcs = [Inputs.Gc2(9000, 50_000_000, 99), Inputs.Gc2(19000, 50_000_000)]; i.Gc = Inputs.GcOf(max: 99); })),
        ["gc.time-share"] = (() => Inputs.With(i => i.Gc = Inputs.GcOf(pct: 10.1)), () => Inputs.With(i => i.Gc = Inputs.GcOf(pct: 10))),
        ["gc.explicit"] = (() => Inputs.With(i => i.Gc = Inputs.GcOf(induced: 3)), () => Inputs.With(i => i.Gc = Inputs.GcOf(induced: 2))),
        ["healthy.gc"] = (() => Inputs.Healthy(), () => Inputs.With(i => i.Gc = Inputs.GcOf(max: 60))),
        ["mem.monotonic-growth"] = (() => Inputs.With(i => i.Gcs = [Inputs.Gc2(5000, 50_000_000), Inputs.Gc2(12_000, 70_000_000), Inputs.Gc2(20_000, 90_000_000), Inputs.Gc2(27_000, 110_000_000)]),
            () => Inputs.With(i => i.Gcs = [Inputs.Gc2(5000, 50_000_000), Inputs.Gc2(12_000, 52_000_000), Inputs.Gc2(20_000, 51_000_000)])),
        ["healthy.memory"] = (() => Inputs.Healthy(), () => Inputs.With(i => i.Gcs = [Inputs.Gc2(5000, 50_000_000), Inputs.Gc2(20_000, 90_000_000)])),
        ["mem.native-gap"] = (() => Inputs.With(i => { i.WorkingSet = Inputs.Flat(1e9); i.GcHeap = Inputs.Flat(100e6); }), () => Inputs.With(i => { i.WorkingSet = Inputs.Flat(400e6); i.GcHeap = Inputs.Flat(200e6); })),
        ["mem.large-type"] = (() => Inputs.With(i => { i.HeapFindings = []; i.TopTypes = [new TopHeapType("App.Big", 90_000_000, 45, true)]; }), () => Inputs.With(i => { i.HeapFindings = []; i.TopTypes = [new TopHeapType("App.Big", 90_000_000, 25, true)]; })),
        ["mem.duplicate-strings"] = (() => Inputs.With(i => { i.HeapFindings = []; i.DuplicateStringBytes = 20L << 20; }), () => Inputs.With(i => { i.HeapFindings = []; i.DuplicateStringBytes = 5L << 20; })),
        ["leak.event-handler"] = (() => Inputs.With(i => i.HeapFindings = [Inputs.Heap("wpf.event-handler")]), () => Inputs.With(i => i.HeapFindings = [])),
        ["leak.dispatcher-timer"] = (() => Inputs.With(i => i.HeapFindings = [Inputs.Heap("wpf.timer")]), () => Inputs.With(i => i.HeapFindings = [Inputs.Heap("wpf.event-handler")])),
        ["leak.static"] = (() => Inputs.With(i => i.HeapFindings = [Inputs.Heap("wpf.static-reference")]), () => Inputs.With(i => i.HeapFindings = [])),
        ["leak.window"] = (() => Inputs.With(i => i.HeapFindings = [Inputs.Heap("wpf.windows-not-released", severity: "high")]), () => Inputs.With(i => i.HeapFindings = [])),
        ["leak.wpf-other"] = (() => Inputs.With(i => i.HeapFindings = [Inputs.Heap("wpf.large-images", severity: "info")]), () => Inputs.With(i => i.HeapFindings = [])),
        ["ui.blocked"] = (() => Inputs.With(i => { i.FreezeInfo = new FreezeInfo(100, 0, 1, 0, 500, [1]); i.Freezes = [Inputs.Freeze(300)]; }), () => Inputs.With(i => i.Freezes = [Inputs.Freeze(99)])),
        ["ui.sync-over-async"] = (() => Inputs.With(i => i.Freezes = [Inputs.Freeze(300, "syncOverAsync")]), () => Inputs.With(i => i.Freezes = [Inputs.Freeze(300, "busy")])),
        ["ui.sleep"] = (() => Inputs.With(i => i.Freezes = [Inputs.Freeze(300, "sleep")]), () => Inputs.With(i => i.Freezes = [Inputs.Freeze(99, "sleep")])),
        ["ui.sync-io"] = (() => Inputs.With(i => i.Freezes = [Inputs.Freeze(60, "syncIo")]), () => Inputs.With(i => i.Freezes = [Inputs.Freeze(40, "syncIo")])),
        ["ui.layout-heavy"] = (() => Inputs.With(i => i.Freezes = [Inputs.Freeze(300, "busy", stack: [Inputs.M("Measure", "System.Windows.UIElement", 20, false)])]), () => Inputs.With(i => i.Freezes = [Inputs.Freeze(300, "busy", stack: [Inputs.M("Crunch", "App.Worker", 21)])])),
        ["healthy.ui"] = (() => Inputs.Healthy(), () => Inputs.With(i => { i.FreezeInfo = new FreezeInfo(100, 0, 1, 0, 500, [1]); i.Freezes = [Inputs.Freeze(300)]; })),
        ["exc.storm"] = (() => Inputs.With(i => { i.ExceptionsPerSec = Inputs.Spike(80, 3); i.Exceptions = new ExceptionInfo(240, 240, 1, true, false); }), () => Inputs.With(i => i.ExceptionsPerSec = Inputs.Spike(80, 1))),
        ["exc.repeated-site"] = (() => Inputs.With(i => i.ExceptionGroups = [new ExceptionGroupRow(1, "System.IO.IOException", "locked", 150, 1000, 9000, Inputs.M("Save", "App.Store", 8), null, null)]),
            () => Inputs.With(i => i.ExceptionGroups = [new ExceptionGroupRow(1, "System.IO.IOException", "locked", 99, 1000, 9000, Inputs.M("Save", "App.Store", 8), null, null)])),
        ["healthy.exceptions"] = (() => Inputs.Healthy(), () => Inputs.With(i => i.Exceptions = new ExceptionInfo(100, 100, 1, true, false))),
        ["lock.contention"] = (() => Inputs.With(i => { i.Locks = new LockInfo(40, 3000, [], false); i.LockRows = [new LockRow(1, 40, 3000, 200, Inputs.M("Add", "App.Cache", 6), null, null, 2, 2)]; }), () => Inputs.With(i => i.Locks = new LockInfo(40, 1500, [], false))),
        ["pool.starvation"] = (() => Inputs.With(i => i.Starvation = new Starvation(true, 2, 0, 40, 200, 5000, "The runtime added threads because queued work was not starting.")), () => Inputs.Healthy()),
        ["healthy.locks"] = (() => Inputs.Healthy(), () => Inputs.With(i => i.Locks = new LockInfo(40, 600, [], false))),
        ["start.slow"] = (() => Inputs.With(i => i.FreezeInfo = new FreezeInfo(100, 0, 0, 0, 4000, [1])), () => Inputs.With(i => i.FreezeInfo = new FreezeInfo(100, 0, 0, 0, 2900, [1]))),
        ["start.jit"] = (() => Inputs.With(i => { i.FreezeInfo = new FreezeInfo(100, 0, 0, 0, 4000, [1]); i.Startup = i.Startup! with { JitTotalMs = 1500, JittedMethods = 4000 }; }), () => Inputs.With(i => { i.FreezeInfo = new FreezeInfo(100, 0, 0, 0, 4000, [1]); i.Startup = i.Startup! with { JitTotalMs = 200 }; })),
        ["build.debug"] = (() => Inputs.With(i => i.Configuration = "Debug"), () => Inputs.With(i => i.Configuration = "Release")),
        ["gc.server-on-desktop"] = (() => Inputs.With(i => i.ServerGc = true), () => Inputs.With(i => { i.ServerGc = true; i.IsDesktopApp = false; })),
        ["data.lost"] = (() => Inputs.With(i => i.LostEvents = 500), () => Inputs.Healthy()),
        ["data.truncated"] = (() => Inputs.With(i => i.Truncated = true), () => Inputs.Healthy()),
        ["data.short"] = (() => Inputs.With(i => i.DurationMs = 3000), () => Inputs.With(i => i.DurationMs = 5000)),
        ["data.partial-snapshot"] = (() => Inputs.With(i => { i.HeapFindings = []; i.HeapPartial = true; }), () => Inputs.With(i => i.HeapFindings = [])),
    };

    public static IEnumerable<object[]> RuleIds() => Cases.Keys.Select(k => new object[] { k });

    private static InsightsResult Run(InsightInput i, string level = "advanced") => InsightEngine.Run(i, level);

    [Fact]
    public void Every_rule_has_a_fire_and_a_quiet_case()
    {
        var ids = InsightEngine.Rules.Select(r => r.Id).ToList();
        Assert.Equal(ids.Count, ids.Distinct().Count());
        Assert.True(ids.Count >= 25, $"{ids.Count} rules");
        Assert.Empty(ids.Except(Cases.Keys));
        Assert.Empty(Cases.Keys.Except(ids));
    }

    [Theory, MemberData(nameof(RuleIds))]
    public void Rule_fires_when_it_must(string id)
    {
        var result = Run(Cases[id].Fire());
        var mine = result.Findings.Where(f => f.RuleId == id).ToList();
        Assert.True(mine.Count > 0, $"{id} did not fire. Not evaluated: {string.Join("; ", result.NotEvaluated.Select(n => n.RuleId + ": " + n.Reason))}");
        foreach (var f in mine)
        {
            Assert.False(string.IsNullOrWhiteSpace(f.Title));
            Assert.False(string.IsNullOrWhiteSpace(f.WhatHappened));
            Assert.False(string.IsNullOrWhiteSpace(f.WhyItMatters));
            Assert.False(string.IsNullOrWhiteSpace(f.HowToFix));
            Assert.DoesNotMatch(@"\{[A-Za-z]+\}", f.Title + f.WhatHappened + f.WhyItMatters + f.HowToFix + f.CodeBefore + f.CodeAfter);
            Assert.True(f.Title.Length <= 90, f.Title);
            Assert.NotEmpty(f.Evidence);
            Assert.NotNull(f.RelatedView);
        }
    }

    [Theory, MemberData(nameof(RuleIds))]
    public void Rule_stays_quiet_when_it_must(string id)
    {
        var result = Run(Cases[id].Quiet());
        Assert.DoesNotContain(result.Findings, f => f.RuleId == id);
    }

    [Fact]
    public void Texts_are_complete_and_free_of_internals()
    {
        foreach (var rule in InsightEngine.Rules.Where(r => !r.Id.StartsWith("leak.", StringComparison.Ordinal)))
            foreach (var part in new[] { "title", "what", "why", "fix" })
                Assert.True(InsightTexts.TryGet($"{rule.Id}.{part}") is { Length: > 0 }, $"{rule.Id}.{part}");
        foreach (var (key, text) in InsightTexts.Templates)
        {
            Assert.DoesNotContain("EventPipe", text, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("ETW", text);
            Assert.DoesNotContain("ClrMD", text);
        }
    }

    [Fact]
    public void Healthy_control_has_no_problems_and_a_high_score()
    {
        var r = Run(Inputs.Healthy());
        Assert.DoesNotContain(r.Findings, f => f.Severity != Severity.Good);
        Assert.True(r.Health.Score >= 90, r.Health.Score.ToString());
        var good = r.Findings.Select(f => f.RuleId).ToHashSet();
        foreach (var id in new[] { "healthy.gc", "healthy.ui", "healthy.memory", "healthy.exceptions", "healthy.locks", "healthy.cpu" }) Assert.Contains(id, good);
    }

    [Fact]
    public void Fixture_shaped_CpuRatio_is_moderate_and_names_the_hot_method()
    {
        // CpuRatio fixture: one user method burns most of the busy time on a worker; no window, no freezes.
        var r = Run(Inputs.With(i => { i.Threads = [Inputs.Thread(1, "main", false, 3000, 90, 5)]; i.FreezeInfo = null; i.HotSpots = [Inputs.Hot(55, "BurnCpu", "App.Program")]; }));
        var top = r.Findings.First();
        Assert.Equal("cpu.hot-spot", top.RuleId);
        Assert.Contains("App.Program.BurnCpu", top.Title);
        Assert.InRange(r.Health.Score!.Value, 60, 89);
    }

    [Fact]
    public void Fixture_shaped_UiFreeze_gives_a_low_ui_score_and_the_culprit()
    {
        var r = Run(Inputs.With(i => { i.FreezeInfo = new FreezeInfo(100, 0, 2, 1, 500, [1]); i.Freezes = [Inputs.Freeze(1200, "sleep"), Inputs.Freeze(400, "sleep", 9000)]; }));
        var top = r.Findings.First();
        Assert.Equal("ui.sleep", top.RuleId);
        Assert.Equal(Severity.Critical, top.Severity);
        Assert.Equal("OnClick", top.Locations[0].Method);
        Assert.True(r.Health.Categories.First(c => c.Category == Category.Ui).Score <= 80);
        Assert.True(r.Health.Score < 90);
    }

    [Fact]
    public void Health_never_improves_when_data_gets_worse()
    {
        InsightInput[] steps =
        [
            Inputs.Healthy(),
            Inputs.With(i => i.Gc = Inputs.GcOf(pct: 12)),
            Inputs.With(i => { i.Gc = Inputs.GcOf(pct: 12, max: 300); i.Gcs = [Inputs.Gc2(9000, 50_000_000, 300)]; }),
            Inputs.With(i => { i.Gc = Inputs.GcOf(pct: 25, max: 700); i.Gcs = [Inputs.Gc2(9000, 50_000_000, 700)]; i.Configuration = "Debug"; }),
            Inputs.With(i => { i.Gc = Inputs.GcOf(pct: 25, max: 700); i.Gcs = [Inputs.Gc2(9000, 50_000_000, 700)]; i.Configuration = "Debug"; i.FreezeInfo = new FreezeInfo(100, 0, 1, 1, 500, [1]); i.Freezes = [Inputs.Freeze(700, "sleep"), Inputs.Freeze(300, "busy", 9000)]; }),
            Inputs.With(i => { i.Gc = Inputs.GcOf(pct: 25, max: 700); i.Gcs = [Inputs.Gc2(9000, 50_000_000, 700)]; i.Configuration = "Debug"; i.FreezeInfo = new FreezeInfo(100, 0, 1, 1, 500, [1]); i.Freezes = [Inputs.Freeze(700, "sleep"), Inputs.Freeze(300, "busy", 9000)]; i.ExceptionsPerSec = Inputs.Spike(90, 5); i.HotSpots = [Inputs.Hot(70)]; }),
        ];
        var last = int.MaxValue;
        foreach (var s in steps)
        {
            var score = Run(s).Health.Score!.Value;
            Assert.True(score <= last, $"score rose from {last} to {score}");
            last = score;
        }
        Assert.True(last < 60, last.ToString());
    }

    [Fact]
    public void Missing_data_is_not_evaluated_with_the_preset_that_fixes_it()
    {
        var r = Run(Inputs.With(i => { i.Profile = "memory"; i.HasSamples = false; i.Alloc = null; i.FreezeInfo = null; i.Freezes = []; i.HotSpots = []; i.Startup = null; i.Locks = null; i.Starvation = null; }));
        Assert.DoesNotContain(r.Findings, f => f.RuleId is "ui.blocked" or "healthy.ui" or "cpu.hot-spot");
        Assert.Contains(r.NotEvaluated, n => n.Reason.Contains("CPU profile") && n.RecordPreset == "cpu");
        Assert.Contains(r.NotEvaluated, n => n.Reason.Contains("Startup") && n.RecordPreset == "startup");
        var alloc = Run(Inputs.With(i => { i.Profile = "cpu"; i.Alloc = null; }));
        Assert.Contains(alloc.NotEvaluated, n => n.Reason == "Record with the Memory profile to check allocations." && n.RecordPreset == "memory");
        Assert.DoesNotContain(alloc.Findings, f => f.RuleId == "alloc.high-rate");
        var noSnapshot = Run(Inputs.Healthy());
        Assert.Contains(noSnapshot.NotEvaluated, n => n.Reason.Contains("heap snapshot") && n.RecordPreset == "memory" && n.Count >= 4);
    }

    [Fact]
    public void Short_or_lossy_recordings_only_report_data_quality()
    {
        var shortRun = Run(Inputs.With(i => { i.DurationMs = 3000; i.Gc = Inputs.GcOf(pct: 40); }));
        Assert.All(shortRun.Findings, f => Assert.Equal(Category.Data, f.Category));
        Assert.Contains(shortRun.Findings, f => f.RuleId == "data.short");
        var lossy = Run(Inputs.With(i => { i.LostEvents = 20_000; i.EventsSeen = 100_000; i.Gc = Inputs.GcOf(pct: 40); }));
        Assert.All(lossy.Findings, f => Assert.Equal(Category.Data, f.Category));
        Assert.Equal(Severity.Critical, lossy.Findings.Single(f => f.RuleId == "data.lost").Severity);
    }

    [Fact]
    public void Lost_event_ratio_boundary()
    {
        InsightInput At(long lost) => Inputs.With(i => { i.LostEvents = lost; i.EventsSeen = 9500; i.Gc = Inputs.GcOf(pct: 40); });
        // 500 / (500 + 9500) = 5 % exactly: still analysed (the limit is "more than 5 %").
        Assert.Contains(Run(At(500)).Findings, f => f.RuleId == "gc.time-share");
        Assert.DoesNotContain(Run(At(501)).Findings, f => f.RuleId == "gc.time-share");
    }

    [Fact]
    public void One_root_cause_is_folded_and_the_beginner_top_five_counts_leads()
    {
        var r = Run(Inputs.With(i =>
        {
            i.FreezeInfo = new FreezeInfo(100, 0, 1, 0, 500, [1]);
            i.Freezes = [Inputs.Freeze(300, "busy", 9000, culprit: Inputs.M("Crunch", "App.Worker", 5))];
            i.HotSpots = [Inputs.Hot(60, "Crunch", "App.Worker", 5)];
            i.Gcs = [Inputs.Gc2(9050, 50_000_000, 250), Inputs.Gc2(20_000, 51_000_000)];
            i.Gc = Inputs.GcOf(max: 250);
        }));
        var blocked = r.Findings.Single(f => f.RuleId == "ui.blocked");
        var hot = r.Findings.Single(f => f.RuleId == "cpu.hot-spot");
        var pause = r.Findings.Single(f => f.RuleId == "gc.long-pause");
        var leads = new[] { blocked, hot, pause }.Where(f => f.GroupLeadId is null).ToList();
        Assert.Single(leads);
        Assert.All(new[] { blocked, hot, pause }.Where(f => f.GroupLeadId is not null), f => Assert.Equal(leads[0].Id, f.GroupLeadId));
        Assert.Equal(2, leads[0].RelatedIds.Count);
    }

    [Fact]
    public void Suppressed_findings_disappear_and_stop_counting()
    {
        var input = Inputs.With(i => i.Gc = Inputs.GcOf(pct: 15));
        var normal = InsightEngine.Run(input, "advanced");
        var muted = InsightEngine.Run(input, "advanced", ["gc.time-share"]);
        Assert.DoesNotContain(muted.Findings, f => f.RuleId == "gc.time-share");
        Assert.Equal(1, muted.Meta.SuppressedCount);
        Assert.True(muted.Health.Score > normal.Health.Score);
    }

    [Fact]
    public void Same_input_gives_identical_output()
    {
        InsightInput Busy() => Inputs.With(i =>
        {
            i.Gc = Inputs.GcOf(pct: 15, g0: 400, induced: 5, max: 300); i.Gcs = [Inputs.Gc2(9000, 50_000_000, 300), Inputs.Gc2(12_000, 80_000_000), Inputs.Gc2(20_000, 120_000_000)];
            i.FreezeInfo = new FreezeInfo(100, 0, 2, 0, 3500, [1]); i.Freezes = [Inputs.Freeze(300, "sleep"), Inputs.Freeze(250, "busy", 12_000)];
            i.HotSpots = [Inputs.Hot(45)]; i.Configuration = "Debug"; i.HeapFindings = [Inputs.Heap("wpf.timer"), Inputs.Heap("wpf.event-handler", "App.B")];
        });
        string Json1() => JsonSerializer.Serialize(InsightEngine.Run(Busy(), "advanced"), ProfilerHost.Core.Protocol.Json.Options);
        Assert.Equal(Json1(), Json1());
    }

    [Fact]
    public void Beginner_level_hides_advanced_evidence_only()
    {
        var input = Inputs.With(i => { i.FreezeInfo = new FreezeInfo(100, 0, 1, 0, 500, [1]); i.Freezes = [Inputs.Freeze(300)]; });
        var beginner = InsightEngine.Run(input, "beginner").Findings.Single(f => f.RuleId == "ui.blocked");
        var advanced = InsightEngine.Run(input, "advanced").Findings.Single(f => f.RuleId == "ui.blocked");
        Assert.DoesNotContain(beginner.Evidence, e => e.Advanced);
        Assert.Contains(advanced.Evidence, e => e.Advanced);
    }

    [Fact]
    public void Finding_texts_match_the_reviewed_snapshot()
    {
        var sample = new (string Id, InsightInput Input)[]
        {
            ("cpu.hot-spot", Cases["cpu.hot-spot"].Fire()), ("gc.long-pause", Cases["gc.long-pause"].Fire()), ("ui.sleep", Cases["ui.sleep"].Fire()),
            ("exc.storm", Cases["exc.storm"].Fire()), ("mem.monotonic-growth", Cases["mem.monotonic-growth"].Fire()), ("healthy.gc", Cases["healthy.gc"].Fire()),
        };
        var text = new StringBuilder();
        foreach (var (id, input) in sample)
        {
            var f = Run(input).Findings.First(x => x.RuleId == id);
            text.AppendLine($"## {f.RuleId} [{f.Severity}/{f.Confidence}] impact {f.ImpactScore}")
                .AppendLine("TITLE: " + f.Title).AppendLine("WHAT:  " + f.WhatHappened).AppendLine("WHY:   " + f.WhyItMatters).AppendLine("FIX:   " + f.HowToFix);
            if (f.CodeBefore is not null) text.AppendLine("BEFORE:").AppendLine(f.CodeBefore).AppendLine("AFTER:").AppendLine(f.CodeAfter);
            foreach (var e in f.Evidence) text.AppendLine($"EVIDENCE: {e.Metric} = {e.Value}{(e.Unit is null ? "" : " " + e.Unit)}{(e.Threshold is null ? "" : " (limit " + e.Threshold + ")")}");
            text.AppendLine();
        }
        var path = Path.Combine(Fixtures.Tools, "ProfilerHost.Tests", "golden", "insights.texts.snap.txt");
        if (Environment.GetEnvironmentVariable("KK_WRITE_GOLDEN") == "1") File.WriteAllText(path, text.ToString().Replace("\r\n", "\n"));
        Assert.Equal(File.ReadAllText(path).Replace("\r\n", "\n"), text.ToString().Replace("\r\n", "\n"));
    }

    [Fact]
    public void Wire_format_matches_the_golden_file_read_by_the_TypeScript_tests()
    {
        var input = Inputs.With(i =>
        {
            i.FreezeInfo = new FreezeInfo(100, 0, 1, 0, 500, [1]); i.Freezes = [Inputs.Freeze(300, "sleep")];
            i.Gc = Inputs.GcOf(pct: 15); i.HotSpots = [Inputs.Hot(45)];
        });
        var node = JsonSerializer.SerializeToNode(InsightEngine.Run(input, "beginner"), ProfilerHost.Core.Protocol.Json.Options)!;
        var path = Path.Combine(Fixtures.Tools, "ProfilerHost.Tests", "golden", "insights.list.response.json");
        if (Environment.GetEnvironmentVariable("KK_WRITE_GOLDEN") == "1")
            File.WriteAllText(path, node.ToJsonString(new JsonSerializerOptions(ProfilerHost.Core.Protocol.Json.Options) { WriteIndented = true }) + "\n");
        Assert.True(JsonNode.DeepEquals(JsonNode.Parse(File.ReadAllText(path)), node), node.ToJsonString());
    }

    [Fact]
    public void Server_gc_setting_is_read_from_runtimeconfig()
    {
        var dir = Directory.CreateTempSubdirectory("kk-rc-").FullName;
        try
        {
            File.WriteAllText(Path.Combine(dir, "App.runtimeconfig.json"), """{"runtimeOptions":{"configProperties":{"System.GC.Server":true}}}""");
            var target = new ProfilerHost.Core.Store.TargetInfo(1, "App", $"dotnet \"{Path.Combine(dir, "App.dll")}\"", "C:/Program Files/dotnet/dotnet.exe", null, null, null, "Release");
            Assert.True(InsightInputBuilder.ReadServerGc(target));
            File.WriteAllText(Path.Combine(dir, "App.runtimeconfig.json"), """{"runtimeOptions":{"configProperties":{}}}""");
            Assert.False(InsightInputBuilder.ReadServerGc(target));
            Assert.Null(InsightInputBuilder.ReadServerGc(target with { CommandLine = "dotnet other.dll", ExePath = "dotnet" }));
        }
        finally { Directory.Delete(dir, true); }
    }
}

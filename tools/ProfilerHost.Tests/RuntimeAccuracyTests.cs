using System.Diagnostics;
using System.Text.Json;
using ProfilerHost.Core;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Events;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>Runtime events of real fixture recordings with known answers.</summary>
public sealed class RuntimeAccuracyTests(Measurements measured) : IAsyncLifetime, IClassFixture<Measurements>
{
    private readonly Bench _bench = new();
    private readonly CpuService _cpu = new(new HeavyWorkGate(), (_, _) => Task.CompletedTask, new HostLog());

    public Task InitializeAsync() => Task.CompletedTask;

    public async Task DisposeAsync()
    {
        _cpu.Dispose();
        await _bench.DisposeAsync();
    }

    private async Task<SessionInfo> Record(string name, string tfm = "net10.0", params string[] args)
    {
        var session = await _bench.RunAsync(_bench.Launch(Fixtures.Dll(name, tfm), Bench.Settings("full", 60), args: args));
        Assert.Equal("saved", session.State);
        return session;
    }

    private Task<QueryResult> Query(SessionInfo s, string view, QueryParams? q = null) => _cpu.QueryAsync(
        (q ?? new() { Limit = 500 }) with { View = view, SessionId = s.SessionId, SessionsDir = _bench.Dir, WorkspaceKey = "ws" }, 1, default);

    private JsonElement Actual(string name) =>
        JsonDocument.Parse(File.ReadAllText(Path.Combine(_bench.Dir, "expected", name + ".actual.json"))).RootElement;

    private static bool Skippable(string tfm) => !Fixtures.HasRuntime(int.Parse(tfm[3..^2]));

    [SkippableTheory]
    [InlineData("net10.0")]
    [InlineData("net8.0")]
    public async Task GcPressure_counts_the_forced_collections_and_measures_pauses(string tfm)
    {
        Skip.If(Skippable(tfm));
        var session = await Record("GcPressure", tfm);
        var result = await Query(session, "gc.events");
        var info = (GcInfo)result.Info!;
        var gcs = result.Rows.Cast<GcRecord>().ToArray();
        var actual = Actual("GcPressure");

        Assert.Equal(5, gcs.Count(g => g.Generation == 2 && g.Reason == "Induced"));
        Assert.Equal(actual.GetProperty("gen2").GetInt32(), info.Gen2);
        Assert.All(gcs, g => Assert.InRange(g.PauseMs, 0.0001, result.Summary.DurationMs));
        Assert.Contains(gcs, g => g.SizeAfter is not null && g.HeapAfterBytes > 0);
        Assert.Contains(gcs, g => g.SizeBefore is not null);
        Assert.InRange(info.TimeInGcPercent, 0.01, 95);
        Assert.Equal(info.Count, info.PauseHistogram.Sum(b => b.Count));

        // Two ways to the same number: our suspend → restart sum, and the runtime's GC.GetTotalPauseDuration().
        var runtime = actual.GetProperty("totalPauseMs").GetDouble();
        measured.Add($"{tfm}: {info.Count} GCs, pause {info.TotalPauseMs:F1} ms from events, {runtime:F1} ms from the runtime; max {info.MaxPauseMs:F2} ms; {info.TimeInGcPercent} % time paused");
        Assert.InRange(info.TotalPauseMs, runtime * 0.75 - 10, runtime * 1.35 + 10);

        var large = (await Query(session, "alloc.large")).Rows.Cast<LargeAllocRow>().Where(r => r.TypeName == "System.Byte[]" && r.ObjectBytes >= 100_000).ToArray();
        measured.Add($"{tfm}: {large.Length} of 200 large arrays observed");
        Assert.InRange(large.Length, 20, 200);
        Assert.Contains(result.Series!, s => s.Id == "gc.size.loh" && s.V.Any(v => v > 0));
    }

    [SkippableTheory]
    [InlineData("net10.0")]
    [InlineData("net8.0")]
    public async Task Exceptions_are_counted_exactly_per_type_and_throw_site(string tfm)
    {
        Skip.If(Skippable(tfm));
        var session = await Record("Exceptions", tfm);
        var result = await Query(session, "exceptions.group");
        var groups = result.Rows.Cast<ExceptionGroupRow>().Where(g => g.TopMethod?.Name == "Thrower.Throw").ToDictionary(g => g.TypeName);
        Assert.Equal(150, groups["System.InvalidOperationException"].Count);
        Assert.Equal(100, groups["System.ArgumentException"].Count);
        Assert.Equal(50, groups["System.FormatException"].Count);
        Assert.Equal("fixture", groups["System.FormatException"].Message);
        Assert.EndsWith("ProfilerFixtures/Exceptions/Program.cs", groups["System.FormatException"].File);

        var source = File.ReadAllLines(Path.Combine(Fixtures.Tools, "ProfilerFixtures", "Exceptions", "Program.cs"));
        var lines = groups.Values.Select(g => (g.TypeName, g.Line)).ToArray();
        measured.Add($"{tfm}: throw lines " + string.Join(", ", lines.Select(l => $"{l.TypeName}={l.Line}")));
        Assert.All(lines, l => Assert.Contains("throw new " + l.TypeName.Split('.')[^1], source[l.Line!.Value - 1]));
        var list = await Query(session, "exceptions.list", new() { Limit = 10, Offset = 295 });
        Assert.True(list.Total >= 300);
    }

    [SkippableTheory]
    [InlineData("net10.0")]
    [InlineData("net8.0")]
    public async Task Contention_wait_time_and_site(string tfm)
    {
        Skip.If(Skippable(tfm));
        var session = await Record("Contention", tfm);
        var result = await Query(session, "locks.list");
        var top = result.Rows.Cast<LockRow>().First();
        var info = (LockInfo)result.Info!;
        measured.Add($"{tfm}: {info.Contentions} contentions, {info.TotalWaitMs:F0} ms waited, owner {(top.OwnerThreadId is null ? "unknown" : "reported")}");
        Assert.Equal("Locker.Fight", top.Method!.Name);
        Assert.True(top.TotalWaitMs >= 1000, $"{top.TotalWaitMs} ms");
        Assert.True(info.Threads.Count >= 3);
        Assert.False(((PoolInfo)(await Query(session, "threads.list")).Info!).Starvation.Suspected);
    }

    [SkippableTheory]
    [InlineData("net10.0")]
    [InlineData("net8.0")]
    public async Task ThreadPoolStarve_is_suspected(string tfm)
    {
        Skip.If(Skippable(tfm));
        var session = await Record("ThreadPoolStarve", tfm);
        var result = await Query(session, "threads.list");
        var starvation = ((PoolInfo)result.Info!).Starvation;
        measured.Add($"{tfm}: starvation {starvation.StarvationAdjustments} + {starvation.BlockingAdjustments} blocking adjustments, up to {starvation.MaxWorkerThreads} threads");
        Assert.True(starvation.Suspected, starvation.Reason);
    }

    [Fact]
    public async Task A_healthy_app_has_counters_a_timeline_and_no_starvation()
    {
        var session = await Record("CpuRatio", "net10.0", "--seconds", "5");
        Assert.False(((PoolInfo)(await Query(session, "threads.list")).Info!).Starvation.Suspected);
        var counters = (await Query(session, "counters.list")).Rows.Cast<CounterRow>().ToDictionary(c => c.Name);
        Assert.True(counters["working-set"].Max > 1_000_000);
        Assert.Equal("bytes", counters["working-set"].Unit);
        Assert.True(counters.ContainsKey("cpu-usage"));

        var timeline = await Query(session, "timeline.series", new() { Points = 5000 });
        Assert.All(timeline.Series!, s => Assert.True(s.T.Length <= 2000 && s.T.SequenceEqual(timeline.Series![0].T)));
        foreach (var id in new[] { "cpu.other", "cpu", "workingSet", "gcHeap" })
            Assert.Contains(timeline.Series!.Single(s => s.Id == id).V, v => v > 0);
        var zoom = await Query(session, "timeline.series", new() { Range = new(1000, 2000) });
        Assert.All(zoom.Series![0].T, t => Assert.InRange(t, 1000, 2000));
        var series = await Query(session, "counters.series", new() { Filter = "working-set,cpu-usage,nope" });
        Assert.Equal(2, series.Series!.Count);
    }

    [SkippableTheory]
    [InlineData("net10.0")]
    [InlineData("net8.0")]
    public async Task Allocation_estimate_is_within_20_percent(string tfm)
    {
        Skip.If(Skippable(tfm));
        const int Churn = 2_000_000;
        var session = await Record("AllocCount", tfm, "--churn", Churn.ToString());
        var result = await Query(session, "alloc.types");
        var info = (AllocInfo)result.Info!;
        var item = result.Rows.Cast<AllocTypeRow>().Single(r => r.TypeName == "LeakItem");
        var truth = (Churn + 10_000) * 32L; // header, method table, int (padded), reference on 64-bit
        var error = 100.0 * (item.EstimatedBytes - truth) / truth;
        measured.Add($"{tfm}: LeakItem estimate {item.EstimatedBytes} B vs {truth} B ({error:F1} %, {item.Samples} samples, {info.Source}, lost {result.LostEvents})");
        Assert.InRange(error, -20, 20);
        Assert.StartsWith("Program.", item.TopMethod!.Name);
        // The .NET 11 CI leg rolls every fixture forward, so a net8.0 build then runs on a modern runtime.
        var modern = tfm == "net10.0" || Environment.GetEnvironmentVariable("DOTNET_ROLL_FORWARD") == "LatestMajor";
        Assert.Equal(modern ? "allocationSampled" : "allocationTick", info.Source);
        var sites = (await Query(session, "alloc.callsites")).Rows.Cast<AllocSiteRow>().ToArray();
        Assert.NotEmpty(sites[0].Stack);
    }

    [Fact]
    public async Task Startup_reports_main_jit_and_assembly_loads()
    {
        var session = await Record("Startup");
        var result = await Query(session, "startup.summary");
        var info = (StartupInfo)result.Info!;
        var rows = result.Rows.Cast<JitRow>().ToArray();
        measured.Add($"startup: Main at {info.TimeToMainMs:F0} ms, {info.JittedMethods} jitted ({info.JitTotalMs} ms for {info.TimedMethods}), {info.PrecompiledMethods} precompiled, {info.AssembliesLoaded} assembly loads; slowest {rows.FirstOrDefault()?.Name}");
        Assert.InRange(info.TimeToMainMs!.Value, 0, result.Summary.DurationMs);
        Assert.True(info.JittedMethods > 0 && info.JitTotalMs > 0);
        Assert.True(info.AssembliesLoaded > 0);
        Assert.NotEmpty(rows);
        Assert.DoesNotContain(rows, r => r.Module == "?");
        Assert.True(info.PrecompiledMethods > 0 && info.PrecompiledPercent is > 0 and < 100);
    }

    [SkippableTheory]
    [InlineData(false)]
    [InlineData(true)]
    [Trait("Category", "Windows")]
    public async Task UiFreeze_is_found_and_the_healthy_variant_has_none(bool healthy)
    {
        Skip.IfNot(OperatingSystem.IsWindows(), "WPF needs Windows");
        var session = await Record("UiFreeze", "net10.0-windows", healthy ? ["--healthy"] : []);
        var result = await Query(session, "ui.freezes");
        var rows = result.Rows.Cast<FreezeRow>().ToArray();
        var info = (FreezeInfo)result.Info!;
        measured.Add($"WPF {(healthy ? "healthy" : "blocking")}: startup {info.StartupBusyMs:F0} ms; freezes: "
            + string.Join("; ", rows.Select(r => $"{r.StartMs:F0}+{r.DurationMs:F0} {r.Kind}/{r.Confidence} {r.Culprit?.Name} <- {r.Leaf?.Name}")));
        if (healthy)
        {
            Assert.Empty(rows);
            return;
        }
        var freeze = Assert.Single(rows, r => r.Culprit?.Name == "Handlers.OnClickBlocking");
        Assert.InRange(freeze.DurationMs, 600, 1000);
        Assert.Equal(("sleep", "hang"), (freeze.Kind, freeze.Severity));
        Assert.Contains((await Query(session, "timeline.markers")).Rows.Cast<MarkerRow>(), m => m.Kind == "freeze");
    }

    /// <summary>More exceptions than are kept, in a profile without CPU sampling.</summary>
    [Fact]
    public async Task An_event_storm_is_capped_stays_fast_and_says_so()
    {
        var session = await _bench.RunAsync(_bench.Launch(Fixtures.Dll("Exceptions"), Bench.Settings("memory", 60), args: ["--storm", "120000"]));
        Assert.Equal("saved", session.State);
        var info = new ProcessStartInfo(LaunchedTarget.DotnetPath()) { RedirectStandardOutput = true, UseShellExecute = false };
        foreach (var a in new[] { Fixtures.HostDll, "analyze", "--session", session.SessionId, "--out", _bench.Dir, "--workspace", "ws" })
            info.ArgumentList.Add(a);
        var clock = Stopwatch.StartNew();
        using var analysis = Process.Start(info)!;
        var output = await analysis.StandardOutput.ReadToEndAsync();
        await analysis.WaitForExitAsync();
        Assert.True(analysis.ExitCode == 0, output);
        var analyzeMs = clock.Elapsed.TotalMilliseconds;

        var result = await Query(session, "exceptions.group");
        var summary = (ExceptionInfo)result.Info!;
        var times = new List<string>();
        foreach (var view in new[] { "exceptions.group", "exceptions.list", "timeline.series", "timeline.markers" })
        {
            clock.Restart();
            await Query(session, view);
            times.Add($"{view} {clock.Elapsed.TotalMilliseconds:F0}");
        }
        var dir = Path.Combine(_bench.Dir, "ws", session.SessionId);
        var peak = CpuData.TryLoad(Path.Combine(dir, "cache", CpuService.CacheFile))!.Meta.PeakWorkingSetBytes;
        measured.Add($"exception storm: {summary.Total} thrown, {summary.Listed} listed, lost {result.LostEvents}, trace {new FileInfo(Path.Combine(dir, "trace.nettrace")).Length >> 10} KB, "
            + $"analyze {analyzeMs:F0} ms, peak {peak >> 20} MB, event cache {new FileInfo(Path.Combine(dir, "cache", CpuService.EventCacheFile)).Length >> 10} KB; views (ms): {string.Join(", ", times)}");
        Assert.True(peak < 400L << 20, $"{peak >> 20} MB");
        Assert.True(summary.Listed <= EventsBuilder.MaxExceptions);
        Assert.Equal(summary.Total > summary.Listed || result.LostEvents > 0, result.Partial);
        Assert.True((await Query(session, "timeline.markers")).Rows.Count <= 500);
    }

    [Fact]
    public async Task Views_answer_quickly_from_the_cache()
    {
        var session = await Record("SampleStorm", "net10.0", "--seconds", "30", "--threads", "64");
        var build = Stopwatch.StartNew();
        await Query(session, "startup.summary");
        build.Stop();
        var dir = Path.Combine(_bench.Dir, "ws", session.SessionId, "cache");
        var events = EventCache.TryLoad(Path.Combine(dir, CpuService.EventCacheFile))!;
        var times = new List<string>();
        var slowest = 0.0;
        foreach (var view in new[] { "gc.events", "alloc.types", "alloc.callsites", "exceptions.group", "locks.list", "threads.list",
            "startup.summary", "counters.list", "ui.freezes", "timeline.series", "timeline.markers" })
        {
            var clock = Stopwatch.StartNew();
            await Query(session, view);
            var ms = clock.Elapsed.TotalMilliseconds;
            slowest = Math.Max(slowest, ms);
            times.Add($"{view} {ms:F0}");
        }
        measured.Add($"30 s storm: first query (builds both caches) {build.Elapsed.TotalMilliseconds:F0} ms; event cache {new FileInfo(Path.Combine(dir, CpuService.EventCacheFile)).Length >> 10} KB, "
            + $"cpu cache {new FileInfo(Path.Combine(dir, CpuService.CacheFile)).Length >> 20} MB; events kept {events.Exceptions.Length + events.Contentions.Length + events.Allocations.Length}; views (ms): {string.Join(", ", times)}");
        // The budget is 100 ms (STATE.md has the measured values); the limit here allows for a slow CI machine.
        Assert.True(slowest < 1000, string.Join(", ", times));
    }
}

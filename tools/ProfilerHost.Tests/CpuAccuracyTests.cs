using System.Diagnostics;
using System.Text.Json;
using ProfilerHost.Core;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Symbols;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;
using Xunit;
using Xunit.Abstractions;

namespace ProfilerHost.Tests;

/// <summary>Prints measured numbers into the `dotnet test` log, so CI shows them for Windows too.</summary>
public sealed class Measurements(IMessageSink sink)
{
    public void Add(string text) => sink.OnMessage(new Xunit.Sdk.DiagnosticMessage("[measured] " + text));
}

/// <summary>Real recordings of fixture apps with known answers (TESTING.md).</summary>
public sealed class CpuAccuracyTests(ITestOutputHelper output, Measurements measured) : IAsyncLifetime, IClassFixture<Measurements>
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
        var session = await _bench.RunAsync(_bench.Launch(Fixtures.Dll(name, tfm), Bench.Settings(seconds: 60), args: args));
        Assert.Equal("saved", session.State);
        return session;
    }

    private Task<QueryResult> Query(SessionInfo s, string view, QueryParams? q = null) => _cpu.QueryAsync(
        (q ?? new() { Limit = 500 }) with { View = view, SessionId = s.SessionId, SessionsDir = _bench.Dir, WorkspaceKey = "ws" }, 1, default);

    private async Task<HotSpotRow[]> HotSpots(SessionInfo s, string? samples = null, bool idle = false) =>
        (await Query(s, "cpu.hotspots", new() { Limit = 500, Samples = samples, IncludeIdle = idle })).Rows.Cast<HotSpotRow>().ToArray();

    private static (int From, int To) Lines(string fixture, string method)
    {
        var source = File.ReadAllLines(Path.Combine(Fixtures.Tools, "ProfilerFixtures", fixture, "Program.cs"));
        var from = Array.FindIndex(source, l => l.Contains(" " + method + "(", StringComparison.Ordinal) && l.Contains("static", StringComparison.Ordinal)) + 1;
        var to = Array.FindIndex(source, from, l => l == "    }") + 1;
        return (from, to);
    }

    [SkippableTheory]
    [InlineData("net10.0")]
    [InlineData("net8.0")]
    public async Task CpuRatio_splits_75_25_and_points_at_the_source(string tfm)
    {
        Skip.IfNot(Fixtures.HasRuntime(int.Parse(tfm[3..^2])));
        var session = await Record("CpuRatio", tfm, "--seconds", "6");

        var running = await HotSpots(session, "running");
        var a = running.Single(r => r.Method.Name == "Work.HotA");
        var b = running.Single(r => r.Method.Name == "Work.HotB");
        var share = 100.0 * a.ExclusiveMs / (a.ExclusiveMs + b.ExclusiveMs);
        measured.Add($"{tfm}: HotA {share:F1} % ({a.ExclusiveSamples} / {b.ExclusiveSamples} samples)");
        Assert.InRange(share, 70, 80);

        // Idle threads of the runtime do not dilute the wall-clock view either.
        var all = await HotSpots(session);
        Assert.InRange(all.Single(r => r.Method.Name == "Work.HotA").PercentSelf, 68, 80);
        Assert.DoesNotContain(all, r => r.Method.Name.Contains("PollForValues") || r.Method.Name.Contains("GateThread"));
        Assert.Contains(await HotSpots(session, idle: true), r => r.Method.Name.Contains("PollForValues"));

        var (from, to) = Lines("CpuRatio", "HotA");
        Assert.EndsWith("ProfilerFixtures/CpuRatio/Program.cs", a.Method.File);
        Assert.InRange(a.Method.Line!.Value, from, to);
        var lines = (await Query(session, "cpu.lines", new() { Filter = a.MethodId.ToString() })).Rows.Cast<LineRow>().ToArray();
        output.WriteLine("HotA lines: " + string.Join(", ", lines.Select(l => $"{l.Line}={l.PercentOfMethod}%")));
        Assert.InRange(lines[0].Line!.Value, from, to);
        var resolved = await _cpu.ResolveAsync(new(session.SessionId, _bench.Dir, "ws", [b.MethodId]), 1, default);
        var (bFrom, bTo) = Lines("CpuRatio", "HotB");
        Assert.InRange(resolved.Methods[0].Line!.Value, bFrom, bTo);

        var after = SessionStore.Open(_bench.Dir, "ws", session.SessionId);
        Assert.Equal("analyzed", after.State);
        Assert.True(after.SampleCount > 1000);
        Assert.InRange(after.SampleIntervalMsMedian!.Value, 0.5, 20);
    }

    [SkippableTheory]
    [InlineData("net10.0")]
    [InlineData("net8.0")]
    public async Task SleepWait_is_waiting_and_not_running(string tfm)
    {
        Skip.IfNot(Fixtures.HasRuntime(int.Parse(tfm[3..^2])));
        var session = await Record("SleepWait", tfm);
        var all = await HotSpots(session);
        foreach (var name in new[] { "Waits.Sleep", "Waits.Delay" })
        {
            var row = all.Single(r => r.Method.Name == name);
            Assert.True(row.InclusiveMs > 1000, $"{name}: {row.InclusiveMs} ms of wall-clock time");
            Assert.True(row.WaitSamples >= 0.95 * row.InclusiveSamples, $"{name}: {row.WaitSamples}/{row.InclusiveSamples} waiting");
        }
        // On .NET 8 a contended `lock` has no framework frame: it is reported as native ("running or waiting").
        var gate = all.Single(r => r.Method.Name == "Waits.LockWait");
        Assert.True(gate.WaitSamples + gate.NativeSamples >= 0.95 * gate.InclusiveSamples);

        var total = (await Query(session, "cpu.hotspots")).Summary.TotalSamples;
        var running = await HotSpots(session, "running");
        foreach (var r in running.Where(r => r.Method.TypeName == "Waits")) Assert.True(r.InclusiveSamples < 0.01 * total, r.Method.Name);
        var runningTotal = (await Query(session, "cpu.hotspots", new() { Samples = "running" })).Summary.TotalSamples;
        measured.Add($"{tfm}: running {runningTotal} of {total} samples");
        Assert.True(runningTotal < 0.1 * total);
    }

    [Theory]
    [InlineData("System.Threading.Thread.<PollGC>g__PollGCWorker|71_0()", true)]
    [InlineData("System.Threading.Thread.PollGC()", true)]
    [InlineData("System.Threading.Thread.Sleep(int32)", false)]
    [InlineData("MyApp.Thread.PollGC()", false)]
    public void Only_the_runtime_GC_poll_helper_is_folded_into_its_caller(string name, bool helper) =>
        Assert.Equal(helper, ProfilerHost.Core.Analysis.Cpu.CpuCacheBuilder.IsGcPollHelper(name));

    [Fact]
    public async Task Recursion_inclusive_time_never_exceeds_the_total()
    {
        var session = await Record("Recursion", "net10.0", "--seconds", "4");
        var result = await Query(session, "cpu.hotspots");
        var down = result.Rows.Cast<HotSpotRow>().Single(r => r.Method.Name == "Recurse.Down");
        // A thread is sometimes stopped at the GC poll of the loop that calls Down, not inside Down (safepoint bias, visible
        // on .NET 11, where it once took 40 % on a CI runner). That time is the loop's own self time, never a helper's row.
        Assert.DoesNotContain(result.Rows.Cast<HotSpotRow>(), r => r.Method.Name.StartsWith("Thread.PollGC", StringComparison.Ordinal));
        var loop = result.Rows.Cast<HotSpotRow>().Where(r => r.Method.Name == "Program.Main (lambda)").Sum(r => r.PercentSelf);
        Assert.InRange(down.PercentOfTotal, 50, 100);
        Assert.InRange(down.PercentOfTotal + loop, 80, 100.1);
        Assert.True(result.Summary.TruncatedStacks > 0, "200 frames are deeper than the sampler records");

        // The same number from the tree: the outermost Down node of every branch, starting at the roots.
        long sum = 0;
        var pending = new Queue<int?>([null]);
        while (pending.TryDequeue(out var parent))
            foreach (var node in (await Query(session, "cpu.calltree", new() { Limit = 500, ParentId = parent })).Rows.Cast<CallTreeRow>())
                if (node.MethodId == down.MethodId) sum += node.InclusiveSamples;
                else pending.Enqueue(node.Id);
        Assert.Equal(sum, down.InclusiveSamples);
        Assert.True(down.InclusiveSamples <= result.Summary.TotalSamples);
    }

    [Fact]
    public async Task Attach_resolves_methods_compiled_before_and_during_the_recording()
    {
        await using var app = await RunningFixture.StartAsync("CpuRatio", "net10.0", "--seconds", "3", "--gate", "--hold", "20");
        var recording = await _bench.Engine.StartAsync(_bench.Attach(app.Process.Id), default);
        await app.GoAsync();
        await app.WaitForLineAsync("DONE ");
        var session = await _bench.Engine.StopAsync(recording.SessionId, default);
        var rows = await HotSpots(session, "running");
        Assert.Equal("Work.HotA", rows[0].Method.Name);
        // A handful of samples can hit a stub that has no method (seen on CI runners); a real share would be a resolution bug.
        Assert.DoesNotContain(rows.Take(10), r => r.Method.Name.Contains("unknown") && r.ExclusiveSamples > rows[0].ExclusiveSamples / 100);
    }

    [Fact]
    public async Task A_cancelled_analysis_leaves_no_cache_and_can_be_repeated()
    {
        var session = await Record("CpuRatio", "net10.0", "--seconds", "1");
        var reference = new SessionRefParams(session.SessionId, _bench.Dir, "ws");
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => _cpu.AnalyzeAsync(reference, 1, new CancellationToken(true)));
        var cache = Path.Combine(_bench.Dir, "ws", session.SessionId, CpuService.CacheDir);
        Assert.False(File.Exists(Path.Combine(cache, CpuService.CacheFile)));
        Assert.Equal("analyzed", (await _cpu.AnalyzeAsync(reference, 2, default)).Summary.State);
        Assert.Equal([CpuService.CacheFile, CpuService.EventCacheFile], Directory.GetFiles(cache).Select(f => Path.GetFileName(f)).Order()); // no .etlx left
    }

    [Fact]
    public async Task Cancelling_during_the_analysis_answers_at_once_and_frees_the_gate_later()
    {
        var session = await Record("CpuRatio", "net10.0", "--seconds", "1");
        var reference = new SessionRefParams(session.SessionId, _bench.Dir, "ws");
        using var cancel = new CancellationTokenSource();
        using var cpu = new CpuService(new HeavyWorkGate(), (name, _) =>
        {
            if (name == "analyze.progress") cancel.Cancel();
            return Task.CompletedTask;
        }, new HostLog());
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => cpu.AnalyzeAsync(reference, 1, cancel.Token));
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                Assert.Equal("analyzed", (await cpu.AnalyzeAsync(reference, 2, default)).Summary.State);
                return;
            }
            catch (ProtocolException e) when (e.Code == "E_BUSY" && attempt < 200) { await Task.Delay(100); }
        }
    }

    [Fact]
    public async Task A_cut_off_trace_is_reported_not_a_crash()
    {
        var session = await Record("CpuRatio", "net10.0", "--seconds", "2");
        var trace = _bench.Trace(session);
        using (var file = File.OpenWrite(trace)) file.SetLength(file.Length / 2);
        try
        {
            var result = await Query(session, "cpu.hotspots");
            output.WriteLine($"half a trace: {result.Summary.TotalSamples} samples");
        }
        catch (ProtocolException e)
        {
            output.WriteLine($"half a trace: {e.Code} {e.Message}");
            Assert.Equal("E_SESSION_CORRUPT", e.Code);
        }
        File.WriteAllText(trace, "not a trace");
        File.SetLastWriteTimeUtc(trace, DateTime.UtcNow.AddMinutes(1));
        Assert.Equal("E_SESSION_CORRUPT", (await Assert.ThrowsAsync<ProtocolException>(() => Query(session, "cpu.hotspots"))).Code);
    }

    [SkippableFact]
    public async Task A_WPF_app_has_one_UI_thread_with_the_blocking_handler_on_it()
    {
        Skip.IfNot(OperatingSystem.IsWindows(), "WPF needs Windows");
        var session = await Record("UiFreeze", "net10.0-windows");
        var threads = (await Query(session, "cpu.threads")).Rows.Cast<ThreadRow>().ToArray();
        var ui = Assert.Single(threads, t => t.IsUi);
        Assert.Equal("high", ui.UiConfidence);

        var rows = (await Query(session, "cpu.hotspots", new() { Limit = 500, Threads = [ui.ThreadId] })).Rows.Cast<HotSpotRow>().ToArray();
        var top = string.Join("; ", rows.OrderByDescending(r => r.ExclusiveSamples).Take(6)
            .Select(r => $"{r.Method.Name} self={r.ExclusiveSamples} wait={r.WaitSamples} native={r.NativeSamples}"));
        var click = rows.Single(r => r.Method.Name == "Handlers.OnClickBlocking");
        measured.Add($"WPF UI thread: {ui.Samples} samples, {ui.WaitSamples} waiting, {ui.NativeSamples} native; OnClickBlocking {click.InclusiveMs:F0} ms; top: {top}");
        Assert.InRange(click.InclusiveMs, 600, 1100); // Thread.Sleep(800)
        Assert.True(click.WaitSamples >= 0.9 * click.InclusiveSamples, top);
        // Check the pump itself. The thread's overall waiting share depends on how much native start-up work WPF did on
        // this machine (a CI runner measured 37 %), so it says nothing about the classification.
        var pump = rows.Single(r => r.Method.Name.EndsWith(".GetMessageW", StringComparison.Ordinal));
        Assert.True(pump.ExclusiveSamples >= 0.1 * ui.Samples && pump.WaitSamples >= 0.9 * pump.ExclusiveSamples, "the idle message pump must count as waiting: " + top);
        Assert.EndsWith("ProfilerFixtures/UiFreeze/Program.cs", click.Method.File);
        Assert.Matches("^[A-Z]:/", click.Method.File);
    }

    /// <summary>About 30 s and more than a million samples: the budgets of the brief.</summary>
    [Trait("Category", "Perf")]
    [Fact]
    public async Task Budgets_for_a_30_second_trace()
    {
        var session = await Record("SampleStorm", "net10.0", "--seconds", "30", "--threads", "64");
        var dir = Path.Combine(_bench.Dir, "ws", session.SessionId);

        // In a process of its own, so the peak is the analysis and not the test runner.
        var info = new ProcessStartInfo(LaunchedTarget.DotnetPath()) { RedirectStandardOutput = true, UseShellExecute = false };
        foreach (var a in new[] { Fixtures.HostDll, "analyze", "--session", session.SessionId, "--out", _bench.Dir, "--workspace", "ws" })
            info.ArgumentList.Add(a);
        var clock = Stopwatch.StartNew();
        using var host = Process.Start(info)!;
        var stdout = await host.StandardOutput.ReadToEndAsync();
        await host.WaitForExitAsync();
        var buildMs = clock.ElapsedMilliseconds;
        Assert.True(host.ExitCode == 0, stdout);

        var data = CpuData.TryLoad(Path.Combine(dir, CpuService.CacheDir, CpuService.CacheFile))!;
        using var symbols = new SymbolResolver();
        var views = new CpuViews(data, symbols);
        var query = new QueryParams { View = "cpu.hotspots", Limit = 100 };
        clock.Restart();
        var page = views.Query(query, default);
        var coldMs = clock.Elapsed.TotalMilliseconds;
        clock.Restart();
        views.Query(query with { Offset = 1 }, default);
        var warmMs = clock.Elapsed.TotalMilliseconds;
        var bytes = JsonSerializer.SerializeToUtf8Bytes(page, Json.Options).Length;

        measured.Add($"trace {session.FileBytes >> 10} KB, {data.Meta.SampleCount} samples, cache {new FileInfo(data.Path).Length >> 10} KB, "
            + $"analyze {buildMs} ms, peak {data.Meta.PeakWorkingSetBytes >> 20} MB, hotspots cold {coldMs:F0} ms warm {warmMs:F1} ms, page {bytes} bytes, lost {data.Meta.LostEvents}");
        Perf.Record("analyze.peak.mb", data.Meta.PeakWorkingSetBytes / 1048576.0);
        Perf.Record("analyze.ms", buildMs);
        Perf.Record("query.hotspots.cold.ms", coldMs);
        Perf.Record("query.hotspots.warm.ms", warmMs);
        Assert.True(buildMs < 15_000, $"analysis took {buildMs} ms");
        Assert.True(data.Meta.PeakWorkingSetBytes < 400L << 20, $"peak {data.Meta.PeakWorkingSetBytes >> 20} MB");
        Assert.True(coldMs < 500, $"first page {coldMs} ms");
        Assert.True(warmMs < 100, $"cached page {warmMs} ms");
    }

    [Fact]
    public void Symbols_are_refused_for_a_missing_or_rebuilt_assembly()
    {
        using var symbols = new SymbolResolver();
        var dll = Fixtures.Dll("CpuRatio");
        var token = System.Reflection.Assembly.LoadFile(dll).GetType("Work")!.GetMethod("HotA")!.MetadataToken;
        var found = symbols.Resolve(dll, token, default, null);
        Assert.EndsWith("CpuRatio/Program.cs", found.File);
        Assert.Equal(SymbolResolver.StaleHint, symbols.Resolve(dll, token, Guid.NewGuid(), null).Hint);
        var missing = symbols.Resolve("/nowhere/Gone.dll", token, default, null);
        Assert.Equal((null, null, SymbolResolver.NoPdbHint), (missing.File, missing.Line, missing.Hint));
        // Found through the project's output folders when the recorded path is gone.
        Assert.Equal(found.Line, symbols.Resolve("/nowhere/CpuRatio.dll", token, default, [Path.GetDirectoryName(dll)!]).Line);
        Assert.Equal("C:/a/b.cs", SymbolResolver.Normalize("c:\\a\\b.cs"));
    }
}

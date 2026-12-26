using System.Diagnostics;
using System.Text.Json;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;
using Xunit;
using Xunit.Abstractions;

namespace ProfilerHost.Tests;

/// <summary>Capture facts against the real fixture apps (EventPipe works on Linux and Windows).</summary>
public class CaptureTests(ITestOutputHelper output)
{
    [Fact]
    public async Task Attach_records_samples_rundown_and_counters()
    {
        await using var bench = new Bench();
        await using var app = await RunningFixture.StartAsync("CpuRatio", "net10.0", "--gate", "--seconds", "4", "--hold", "30");
        var recording = await bench.Engine.StartAsync(bench.Attach(app.Process.Id), default);
        await app.GoAsync();
        await app.WaitForLineAsync("DONE ");
        var s = await bench.Engine.StopAsync(recording.SessionId, default);

        Assert.Equal("saved", s.State);
        Assert.Equal(["starting", "recording", "stopping", "saved"], bench.States);
        Assert.Null(s.LimitHit);
        Assert.False(s.Partial);
        Assert.Equal(0, s.LostEvents);
        Assert.InRange(s.DurationMs, 3500, 25_000);
        Assert.Equal("CpuRatio", s.Title);
        Assert.StartsWith("10.", s.Target.RuntimeVersion);
        Assert.Equal("net10.0", s.Target.Tfm);
        Assert.Equal(TargetInspector.HostArch, s.Target.Arch);
        Assert.Equal(new FileInfo(bench.Trace(s)).Length, s.FileBytes);
        var facts = TraceFacts.Read(bench.Trace(s));
        Assert.True(facts.Samples > 500, $"samples: {facts.Samples}");
        Assert.True(facts.CounterBatches > 0);
        Assert.Contains("HotA", facts.RundownMethods);
        Assert.Contains("HotB", facts.RundownMethods);
        Assert.Contains(bench.Events, e => e.Name == "session.progress");
        Assert.False(app.Process.HasExited); // stopping a recording never touches the app
        Assert.Equal(s.SessionId, SessionStore.Open(bench.Dir, "ws", s.SessionId).SessionId);
    }

    [SkippableFact]
    public async Task Launch_captures_from_the_first_method()
    {
        foreach (var tfm in new[] { "net10.0", "net8.0" })
        {
            Skip.If(tfm == "net8.0" && !Fixtures.HasRuntime(8), ".NET 8 runtime not installed");
            await using var bench = new Bench();
            var s = await bench.RunAsync(bench.Launch(Fixtures.Dll("Startup", tfm), Bench.Settings("startup")));
            Assert.Equal("saved", s.State);
            Assert.Equal("targetExited", s.LimitHit);
            Assert.Equal("E_TARGET_EXITED", s.Reason!.Code);
            Assert.Equal(tfm, s.Target.Tfm);
            var facts = TraceFacts.Read(bench.Trace(s));
            Assert.Contains("FirstMethod", facts.JittedMethods);
            Assert.Contains("<Main>$", facts.JittedMethods);
            Assert.True(facts.LoaderEvents > 0);
            Assert.True(facts.Samples > 0);
        }
    }

    [Theory]
    [InlineData("SleepWait", "cpu")]
    [InlineData("Exceptions", "quick")]
    [InlineData("Contention", "cpu")]
    [InlineData("GcPressure", "memory")]
    [InlineData("AllocCount", "memory")]
    [InlineData("ThreadPoolStarve", "cpu")]
    [InlineData("StaticEventLeak", "full")]
    [InlineData("Recursion", "cpu")]
    public async Task Each_fixture_can_be_recorded(string fixture, string profile)
    {
        await using var bench = new Bench();
        var s = await bench.RunAsync(bench.Launch(Fixtures.Dll(fixture), Bench.Settings(profile)));
        Assert.Equal("saved", s.State);
        Assert.Equal(0, s.LostEvents);
        var facts = TraceFacts.Read(bench.Trace(s));
        output.WriteLine($"{fixture}: {s.FileBytes} B, samples {facts.Samples}, exceptions {facts.Exceptions}, contention {facts.Contentions}, gc {facts.GcStarts}, alloc {facts.Allocations}");
        Assert.NotEmpty(facts.RundownMethods);
        if (fixture == "Exceptions") Assert.Equal(300, facts.Exceptions);
        if (fixture == "Contention") Assert.True(facts.Contentions > 0);
        if (fixture == "GcPressure") Assert.True(facts.GcStarts >= 5);
        if (fixture is "GcPressure" or "AllocCount") Assert.True(facts.Allocations > 0, "no allocation events");
    }

    [Fact]
    public async Task The_safety_maximum_stops_an_open_recording_and_leaves_the_app_running()
    {
        await using var bench = new Bench();
        await using var app = await RunningFixture.StartAsync("SleepWait", "net10.0", "--ms", "1", "--hold", "60");
        var s = await bench.RunAsync(bench.Attach(app.Process.Id, Bench.Settings(seconds: 0) with { MaxDurationSeconds = 2 }));
        Assert.Equal("saved", s.State);
        Assert.Equal("duration", s.LimitHit);
        Assert.Equal("E_LIMIT_REACHED", s.Reason!.Code);
        Assert.InRange(s.DurationMs, 1900, 6000);
        Assert.False(app.Process.HasExited);
    }

    [Fact]
    public async Task Shutting_the_host_down_leaves_the_launched_app_running()
    {
        await using var bench = new Bench();
        var recording = await bench.Engine.StartAsync(bench.Launch(Fixtures.Dll("GcPressure"), null, null, "--hold", "30"), CancellationToken.None);
        using var app = Process.GetProcessById(recording.Pid);
        try
        {
            await bench.Engine.DisposeAsync(); // what `shutdown` runs
            Assert.False(app.WaitForExit(1000), "the app was closed with the host");
        }
        finally { app.Kill(entireProcessTree: true); }
    }

    [Fact]
    public async Task The_size_cap_stops_and_marks_the_trace_truncated()
    {
        await using var bench = new Bench();
        var p = bench.Launch(Fixtures.Dll("GcPressure"), Bench.Settings("full", 60) with { MaxFileMB = 1 }, null, "--hold", "30");
        var s = await bench.RunAsync(p);
        Assert.Equal("saved", s.State);
        Assert.Equal("fileSize", s.LimitHit);
        Assert.True(s.Truncated);
        Assert.True(TraceFacts.Read(bench.Trace(s)).Samples > 0); // still readable
        using var app = Process.GetProcessById(s.Target.Pid);
        app.Kill(entireProcessTree: true);
    }

    [Fact]
    public async Task A_killed_target_keeps_the_data_recorded_so_far()
    {
        await using var bench = new Bench();
        await using var app = await RunningFixture.StartAsync("CpuRatio", "net10.0", "--seconds", "60");
        var recording = await bench.Engine.StartAsync(bench.Attach(app.Process.Id), default);
        await Task.Delay(1500);
        app.Process.Kill();
        var s = await recording.Completion.WaitAsync(TimeSpan.FromSeconds(90));
        Assert.Equal("targetExited", s.LimitHit);
        Assert.Equal("saved", s.State);
        Assert.True(s.FileBytes > 0);
    }

    [Fact]
    public async Task Only_one_recording_at_a_time_and_cancel_leaves_nothing_running()
    {
        await using var bench = new Bench();
        await using var app = await RunningFixture.StartAsync("SleepWait", "net10.0", "--ms", "1", "--hold", "60");
        var first = await bench.Engine.StartAsync(bench.Attach(app.Process.Id), default);
        var busy = await Assert.ThrowsAsync<ProtocolException>(() => bench.Engine.StartAsync(bench.Attach(app.Process.Id), default));
        Assert.Equal("E_BUSY", busy.Code);
        Assert.Throws<ProtocolException>(() => bench.Engine.Delete(new SessionRefParams(first.SessionId, bench.Dir, "ws")));
        await bench.Engine.StopAsync(first.SessionId, default);

        using var cancelled = new CancellationTokenSource();
        cancelled.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => bench.Engine.StartAsync(bench.Launch(Fixtures.Dll("CpuRatio")), cancelled.Token));
        // Cancel while the launch is in progress: either outcome is clean, and no suspended app stays behind.
        using var soon = new CancellationTokenSource(30);
        try
        {
            var launched = await bench.Engine.StartAsync(bench.Launch(Fixtures.Dll("CpuRatio"), args: ["--seconds", "1"]), soon.Token);
            await bench.Engine.StopAsync(launched.SessionId, default);
        }
        catch (OperationCanceledException) { /* cancelled in time */ }
        // The gate is free again.
        var again = await bench.Engine.StartAsync(bench.Attach(app.Process.Id), default);
        Assert.Equal("saved", (await bench.Engine.StopAsync(again.SessionId, default)).State);
    }

    [Fact]
    public async Task The_environment_variable_fallback_records_a_complete_trace()
    {
        await using var bench = new Bench();
        var s = await bench.RunAsync(bench.Launch(Fixtures.Dll("Exceptions"), Bench.Settings("cpu"), "env"));
        Assert.Equal("saved", s.State);
        var facts = TraceFacts.Read(bench.Trace(s));
        Assert.Equal(300, facts.Exceptions);
        Assert.NotEmpty(facts.RundownMethods);
    }

    [Theory]
    [InlineData(999_999_999, "E_TARGET_NOT_FOUND")]
    [InlineData(0, "E_BAD_REQUEST")]
    public async Task Bad_targets_are_refused(int pid, string code)
    {
        await using var bench = new Bench();
        var e = await Assert.ThrowsAsync<ProtocolException>(() => bench.Engine.StartAsync(bench.Attach(pid), default));
        Assert.Equal(code, e.Code);
    }

    [Fact]
    public async Task A_missing_program_and_an_old_runtime_are_refused()
    {
        await using var bench = new Bench();
        var missing = await Assert.ThrowsAsync<ProtocolException>(() => bench.Engine.StartAsync(bench.Launch("/nope/App.dll"), default));
        Assert.Equal("E_TARGET_NOT_FOUND", missing.Code);
        Directory.CreateDirectory(bench.Dir);
        var old = Path.Combine(bench.Dir, "Old.dll");
        File.WriteAllText(old, "");
        File.WriteAllText(Path.Combine(bench.Dir, "Old.runtimeconfig.json"), """{"runtimeOptions":{"tfm":"net5.0"}}""");
        var unsupported = await Assert.ThrowsAsync<ProtocolException>(() => bench.Engine.StartAsync(bench.Launch(old), default));
        Assert.Equal("E_UNSUPPORTED_RUNTIME", unsupported.Code);
    }

    [Fact]
    public async Task Live_counters_arrive_about_once_per_second()
    {
        await using var bench = new Bench();
        await using var app = await RunningFixture.StartAsync("CpuRatio", "net10.0", "--seconds", "30");
        var id = await bench.Engine.SubscribeAsync(new LiveSubscribeParams(app.Process.Id, 1000), default);
        await Task.Delay(4500);
        await bench.Engine.UnsubscribeAsync(id);
        var samples = bench.Events.Where(e => e.Name == "live.sample").Select(e => (LiveSample)e.Data).ToArray();
        Assert.InRange(samples.Length, 2, 5);
        var last = samples[^1];
        output.WriteLine(last.ToString());
        Assert.Equal(id, last.SubscriptionId);
        Assert.True(last.CpuPercent > 0);
        Assert.True(last.WorkingSetBytes > 1_000_000);
        Assert.NotNull(last.GcHeapBytes);
        Assert.NotNull(last.AllocBytesPerSec);
        Assert.NotNull(last.Gen0);
        Assert.NotNull(last.ThreadCount);
    }

    /// <summary>Forces real drops: a tiny buffer and a reader that waits until the app has flooded it.</summary>
    [Fact]
    public async Task Events_dropped_by_the_runtime_are_counted()
    {
        await using var app = await RunningFixture.StartAsync("Exceptions", "net10.0", "--gate", "--storm", "60000", "--hold", "60");
        var provider = new ProviderSpec(CaptureProfiles.Runtime, System.Diagnostics.Tracing.EventLevel.Informational,
            RuntimeKeywords.Exception | RuntimeKeywords.Stack).ToEventPipe();
        var client = new Microsoft.Diagnostics.NETCore.Client.DiagnosticsClient(app.Process.Id);
        using var session = await client.StartEventPipeSessionAsync([provider], requestRundown: false, circularBufferMB: 4, default);
        await app.GoAsync();
        await app.WaitForLineAsync("DONE ");
        var path = Path.Combine(Path.GetTempPath(), "kk-drop-" + Guid.NewGuid().ToString("n")[..8] + ".nettrace");
        try
        {
            await using (var file = File.Create(path))
            {
                var copy = session.EventStream.CopyToAsync(file);
                await session.StopAsync(default);
                await copy.WaitAsync(TimeSpan.FromSeconds(60));
            }
            var lost = Recording.CountLostEvents(path);
            output.WriteLine($"lost events: {lost}");
            Assert.True(lost > 0, $"lost: {lost}");
            Assert.True(TraceFacts.Read(path).Exceptions < 60_300);
        }
        finally { File.Delete(path); }
    }

    /// <summary>SPEC budget: host ≤ 250 MB while recording for 30 s. Uses the real host process.</summary>
    [Trait("Category", "Perf")]
    [Fact]
    public async Task Host_peak_working_set_for_a_30_second_recording_is_within_budget()
    {
        var dir = Path.Combine(Path.GetTempPath(), "kk-budget-" + Guid.NewGuid().ToString("n")[..8]);
        var info = new ProcessStartInfo(LaunchedTarget.DotnetPath()) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (var a in new[] { Fixtures.HostDll, "collect", "--launch", Fixtures.Dll("CpuRatio"), "--profile", "full", "--seconds", "30", "--out", dir, "--", "--seconds", "32", "--out", dir })
            info.ArgumentList.Add(a);
        using var host = Process.Start(info)!;
        var errors = host.StandardError.ReadToEndAsync();
        var appPid = 0;
        try
        {
            var stdout = await host.StandardOutput.ReadToEndAsync().WaitAsync(TimeSpan.FromSeconds(120));
            await host.WaitForExitAsync();
            Assert.True(host.ExitCode == 0, stdout + await errors);
            var session = JsonSerializer.Deserialize<SessionInfo>(stdout.Trim().Split('\n')[^1], Json.Options)!;
            appPid = session.Target.Pid;
            output.WriteLine($"host peak working set: {session.HostPeakWorkingSetBytes / 1048576.0:F1} MB, trace {session.FileBytes / 1048576.0:F1} MB, {session.DurationMs} ms, lost {session.LostEvents}");
            Assert.InRange(session.DurationMs, 29_000, 40_000);
            Perf.Record("capture30s.peak.mb", session.HostPeakWorkingSetBytes!.Value / 1048576.0);
            Assert.InRange(session.HostPeakWorkingSetBytes!.Value, 1, 250L * 1024 * 1024);
        }
        finally
        {
            if (!host.HasExited) host.Kill(entireProcessTree: true);
            try { if (appPid > 0) Process.GetProcessById(appPid).Kill(); }
            catch (ArgumentException) { /* already gone */ }
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
        }
    }

    [SkippableTheory]
    [InlineData("UiFreeze")]
    [InlineData("StaticEventLeakWpf")]
    public async Task Wpf_fixtures_can_be_recorded(string fixture)
    {
        Skip.IfNot(OperatingSystem.IsWindows(), "WPF needs Windows");
        await using var bench = new Bench();
        var s = await bench.RunAsync(bench.Launch(Fixtures.Dll(fixture, "net10.0-windows")));
        Assert.Equal("saved", s.State);
        Assert.NotEmpty(TraceFacts.Read(bench.Trace(s)).RundownMethods);
    }

    [Theory]
    [InlineData("CpuRatio")]
    [InlineData("SleepWait")]
    [InlineData("AllocCount")]
    [InlineData("GcPressure")]
    [InlineData("Exceptions")]
    [InlineData("Contention")]
    [InlineData("ThreadPoolStarve")]
    [InlineData("StaticEventLeak")]
    [InlineData("Recursion")]
    [InlineData("Startup")]
    public async Task Selfcheck_prints_the_ground_truth(string fixture)
    {
        var info = new ProcessStartInfo(LaunchedTarget.DotnetPath()) { RedirectStandardOutput = true, UseShellExecute = false };
        info.ArgumentList.Add(Fixtures.Dll(fixture));
        info.ArgumentList.Add("--selfcheck");
        using var process = Process.Start(info)!;
        var text = await process.StandardOutput.ReadToEndAsync().WaitAsync(TimeSpan.FromSeconds(30));
        await process.WaitForExitAsync();
        var json = JsonDocument.Parse(text).RootElement;
        Assert.Equal(fixture, json.GetProperty("fixture").GetString());
        Assert.NotEmpty(json.GetProperty("expected").EnumerateObject());
    }
}

using System.Diagnostics;
using System.Reflection;
using System.Reflection.Emit;
using ProfilerHost.Core;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>Regressions of the capture fixes (docs/profiler/fixes/STAGE-02.md).</summary>
public class CaptureFixTests
{
    private static string Code(Action action) => Assert.Throws<ProtocolException>(action).Code;

    [Fact]
    public async Task The_gate_lets_only_a_snapshot_of_the_recorded_process_in()
    {
        var gate = new HeavyWorkGate();
        var recording = gate.Enter("recording");
        Assert.Equal("E_BUSY", Code(() => gate.EnterSnapshot(7))); // the recorded process is not known yet
        recording.AllowSnapshotOf(7);
        Assert.Equal("E_BUSY", Code(() => gate.EnterSnapshot(8)));
        Assert.Equal("E_BUSY", Code(() => gate.Enter("heap analysis")));

        var snapshot = gate.EnterSnapshot(7);
        Assert.Equal("E_BUSY", Code(() => gate.EnterSnapshot(7))); // one at a time
        var closing = recording.CloseToSnapshotsAsync();
        Assert.False(closing.IsCompleted);
        recording.Dispose();
        Assert.Equal("E_BUSY", Code(() => gate.Enter("analysis"))); // the snapshot still holds the gate
        snapshot.Dispose();
        await closing.WaitAsync(TimeSpan.FromSeconds(5));
        gate.Enter("analysis").Dispose();
    }

    /// <summary>The real dump source, but it waits until the test lets it capture.</summary>
    private sealed class HeldSource(Task go, TaskCompletionSource entered) : IHeapSource
    {
        private readonly IHeapSource _inner = SnapshotService.Source(null);
        public string Kind => _inner.Kind;

        public async Task<IHeapCapture> CaptureAsync(int pid, string workDir, CancellationToken ct)
        {
            entered.TrySetResult();
            await go.WaitAsync(ct);
            return await _inner.CaptureAsync(pid, workDir, ct);
        }
    }

    [Fact]
    public async Task A_snapshot_during_a_recording_is_kept_when_the_recording_ends_first()
    {
        await using var bench = new Bench(); // only its folder is used: the engine needs the shared gate
        await using var app = await RunningFixture.StartAsync("SleepWait", "net10.0", "--ms", "1", "--hold", "90");
        var gate = new HeavyWorkGate();
        await using var engine = new CaptureEngine((_, _) => Task.CompletedTask, new HostLog(), gate);
        var go = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        using var service = new SnapshotService(gate, (_, _) => Task.CompletedTask, new HostLog()) { SourceFactory = _ => new HeldSource(go.Task, entered) };

        var recording = await engine.StartAsync(bench.Attach(app.Process.Id), default);
        var taking = service.TakeAsync(new SnapshotTakeParams
        {
            Pid = app.Process.Id, SessionsDir = bench.Dir, WorkspaceKey = "ws", SessionId = recording.SessionId, CollectFirst = false, Force = true,
        }, 1, default);
        await Task.WhenAny(entered.Task, taking).WaitAsync(TimeSpan.FromSeconds(30));
        if (taking.IsCompleted) await taking; // shows why it did not start

        var stopping = engine.StopAsync(recording.SessionId, default);
        for (var i = 0; i < 600 && SessionStore.Open(bench.Dir, "ws", recording.SessionId).State == "recording"; i++) await Task.Delay(50);
        Assert.Equal("saved", SessionStore.Open(bench.Dir, "ws", recording.SessionId).State); // on disk at once
        Assert.False(stopping.IsCompleted); // but not announced, and no analysis may start
        Assert.Equal("E_BUSY", Code(() => gate.Enter("analysis")));

        go.SetResult();
        var snapshot = (await taking.WaitAsync(TimeSpan.FromSeconds(60))).Snapshot;
        var session = await stopping.WaitAsync(TimeSpan.FromSeconds(30));
        Assert.Equal("saved", session.State);
        Assert.Equal([snapshot.SnapshotId], session.SnapshotIds);
        var onDisk = SessionStore.Open(bench.Dir, "ws", recording.SessionId);
        Assert.Equal("saved", onDisk.State);
        Assert.Equal([snapshot.SnapshotId], onDisk.SnapshotIds);
        Assert.NotNull(onDisk.RecordingStartedUtc);
        gate.Enter("analysis").Dispose();
    }

    [Fact]
    public void A_snapshot_marker_counts_from_the_start_of_the_trace()
    {
        var created = new DateTime(2026, 1, 1, 12, 0, 0, DateTimeKind.Utc);
        var session = new SessionInfo { CreatedUtc = created.ToString("O"), RecordingStartedUtc = created.AddSeconds(8).ToString("O") };
        Assert.Equal(2000, SnapshotService.AtMs(session, created.AddSeconds(10)));
        Assert.Equal(10_000, SnapshotService.AtMs(session with { RecordingStartedUtc = null }, created.AddSeconds(10))); // older sessions
        Assert.Null(SnapshotService.AtMs(null, created));
    }

    [SkippableFact]
    public async Task A_launched_app_that_never_connects_is_not_reported_as_cancelled()
    {
        Skip.If(OperatingSystem.IsWindows(), "uses a shell script as the program that is not .NET");
        await using var bench = new Bench();
        var script = Path.Combine(bench.Dir, "not-dotnet");
        Directory.CreateDirectory(bench.Dir);
        File.WriteAllText(script, "#!/bin/sh\nexec sleep 30\n");
        File.SetUnixFileMode(script, UnixFileMode.UserRead | UnixFileMode.UserExecute);
        var before = Recording.ConnectTimeout;
        Recording.ConnectTimeout = TimeSpan.FromSeconds(1);
        try
        {
            // The race was between two tasks cancelled by the same timer, so try a few times.
            for (var i = 0; i < 3; i++)
                Assert.Equal("E_NOT_DOTNET", (await Assert.ThrowsAsync<ProtocolException>(() => bench.Engine.StartAsync(bench.Launch(script), default))).Code);
        }
        finally { Recording.ConnectTimeout = before; }
    }

    [Fact]
    public async Task The_events_of_a_launched_app_are_read_from_before_it_runs()
    {
        await using var bench = new Bench();
        var before = Recording.OpenTrace;
        var states = new List<int>();
        // The trace file is opened by the reader: that must happen before session.start goes on to announce anything.
        Recording.OpenTrace = path => { states.Add(bench.States.Length); return before(path); };
        try
        {
            var recording = await bench.Engine.StartAsync(bench.Launch(Fixtures.Dll("Startup")), default);
            Assert.Equal([1], states); // only "starting" so far
            var s = await recording.Completion.WaitAsync(TimeSpan.FromSeconds(60));
            Assert.Equal("saved", s.State);
            Assert.NotNull(s.RecordingStartedUtc);
        }
        finally { Recording.OpenTrace = before; }
    }

    [Theory]
    [InlineData(true, false, "release")]
    [InlineData(false, true, "debug")]
    [InlineData(true, true, "debug")]
    public void Only_the_disabled_optimizer_makes_a_debug_build(bool tracking, bool disableOptimizer, string expected)
    {
        var assembly = new PersistedAssemblyBuilder(new AssemblyName("Flags"), typeof(object).Assembly);
        assembly.SetCustomAttribute(new CustomAttributeBuilder(typeof(DebuggableAttribute).GetConstructor([typeof(bool), typeof(bool)])!, [tracking, disableOptimizer]));
        assembly.DefineDynamicModule("Flags");
        var path = Path.Combine(Path.GetTempPath(), "kk-flags-" + Guid.NewGuid().ToString("n")[..8] + ".dll");
        try
        {
            assembly.Save(path);
            Assert.Equal(expected, TargetInspector.Inspect(path).Configuration);
        }
        finally { File.Delete(path); }
    }

    [Fact]
    public async Task A_launched_app_that_reads_its_input_does_not_hang()
    {
        await using var bench = new Bench();
        // `--gate` makes the fixture wait in Console.ReadLine() before it does anything.
        var s = await bench.RunAsync(bench.Launch(Fixtures.Dll("Startup"), Bench.Settings("startup", 20), null, "--gate"));
        Assert.Equal("targetExited", s.LimitHit);
    }

    [Fact]
    public async Task A_live_subscription_of_a_closed_app_no_longer_keeps_the_host_busy()
    {
        await using var bench = new Bench();
        await using var app = await RunningFixture.StartAsync("SleepWait", "net10.0", "--ms", "1", "--hold", "60");
        await bench.Engine.SubscribeAsync(new LiveSubscribeParams(app.Process.Id, 1000), default);
        Assert.True(bench.Engine.Busy);
        app.Process.Kill(entireProcessTree: true);
        for (var i = 0; i < 300 && bench.Engine.Busy; i++) await Task.Delay(100);
        Assert.False(bench.Engine.Busy);
        Assert.Contains(bench.Events, e => e.Name == "live.ended");
    }

    [SkippableFact]
    public async Task Attaching_to_a_just_started_app_waits_for_its_runtime()
    {
        Skip.If(OperatingSystem.IsWindows(), "a shell `exec` gives a .NET app that starts late under a known process id");
        await using var bench = new Bench();
        var start = new ProcessStartInfo("/bin/sh") { RedirectStandardOutput = true };
        foreach (var a in new[] { "-c", "sleep 1; exec \"$0\" \"$1\" --hold 30 --out \"$2\"", LaunchedTarget.DotnetPath(), Fixtures.Dll("Startup"), bench.Dir })
            start.ArgumentList.Add(a);
        using var app = Process.Start(start)!;
        try
        {
            Assert.Equal("E_NOT_DOTNET", (await Assert.ThrowsAsync<ProtocolException>(() => bench.Engine.StartAsync(bench.Attach(app.Id), default))).Code);
            var recording = await bench.Engine.StartAsync(bench.Attach(app.Id) with { WaitForRuntime = true }, default);
            Assert.Equal("saved", (await bench.Engine.StopAsync(recording.SessionId, default)).State);
        }
        finally { app.Kill(entireProcessTree: true); }
    }

    [Fact]
    public async Task An_app_that_has_exited_is_not_waited_for()
    {
        await using var bench = new Bench();
        var app = await RunningFixture.StartAsync("Startup", "net10.0", "--hold", "30");
        var pid = app.Process.Id;
        await app.DisposeAsync();
        var clock = Stopwatch.StartNew();
        await Assert.ThrowsAsync<ProtocolException>(() => bench.Engine.StartAsync(bench.Attach(pid) with { WaitForRuntime = true }, default));
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(3), clock.Elapsed.ToString());
    }
}

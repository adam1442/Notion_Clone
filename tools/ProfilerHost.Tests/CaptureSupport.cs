using System.Collections.Concurrent;
using System.Diagnostics;
using Microsoft.Diagnostics.Tracing;
using Microsoft.Diagnostics.Tracing.Parsers;
using Microsoft.Diagnostics.Tracing.Parsers.Clr;
using ProfilerHost.Core;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Store;
using Xunit;

// Recordings measure timing and memory: one test at a time.
[assembly: CollectionBehavior(DisableTestParallelization = true)]

namespace ProfilerHost.Tests;

internal static class Fixtures
{
    // …/tools/ProfilerHost.Tests/bin/<config>/net10.0/
    private static readonly DirectoryInfo Out = new(AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar));
    public static readonly string Config = Out.Parent!.Name;
    public static readonly string Tools = Out.Parent!.Parent!.Parent!.Parent!.FullName;

    /// <summary>The host in its OWN output folder (what ships, with its app-local dependencies).</summary>
    public static string HostDll => Path.Combine(Tools, "ProfilerHost", "bin", Config, "net8.0", "ProfilerHost.dll");

    public static string Dll(string name, string tfm = "net10.0") => Path.Combine(Tools, "ProfilerFixtures", name, "bin", Config, tfm, name + ".dll");

    public static bool HasRuntime(int major) =>
        EnvCheck.RunAsync(null, default).GetAwaiter().GetResult().Runtimes
            .Any(r => r.Name == "Microsoft.NETCore.App" && r.Version.StartsWith(major + ".", StringComparison.Ordinal));
}

/// <summary>A fixture started by the test itself (for attach). Killed, with its children, on dispose.</summary>
internal sealed class RunningFixture : IAsyncDisposable
{
    public Process Process { get; }

    private RunningFixture(Process process) => Process = process;

    public static async Task<RunningFixture> StartAsync(string name, string tfm = "net10.0", params string[] args)
    {
        var info = new ProcessStartInfo(LaunchedTarget.DotnetPath())
        {
            RedirectStandardInput = true, RedirectStandardOutput = true, UseShellExecute = false,
        };
        info.ArgumentList.Add(Fixtures.Dll(name, tfm));
        info.ArgumentList.Add("--out");
        info.ArgumentList.Add(Path.Combine(Path.GetTempPath(), "kk-fixture-out"));
        foreach (var a in args) info.ArgumentList.Add(a);
        var fixture = new RunningFixture(Process.Start(info)!);
        await fixture.WaitForLineAsync("READY ");
        return fixture;
    }

    public async Task WaitForLineAsync(string prefix)
    {
        while (await Process.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(60)) is { } line)
            if (line.StartsWith(prefix, StringComparison.Ordinal)) return;
        throw new InvalidOperationException($"The fixture ended without printing {prefix}");
    }

    public async Task GoAsync()
    {
        await Process.StandardInput.WriteLineAsync("go");
        await Process.StandardInput.FlushAsync();
    }

    public async ValueTask DisposeAsync()
    {
        if (!Process.HasExited) Process.Kill(entireProcessTree: true);
        await Process.WaitForExitAsync();
        Process.Dispose();
    }
}

/// <summary>A capture engine writing into its own temporary folder, collecting the events.</summary>
internal sealed class Bench : IAsyncDisposable
{
    public string Dir { get; } = Path.Combine(Path.GetTempPath(), "kk-sessions-" + Guid.NewGuid().ToString("n")[..8]);
    public ConcurrentQueue<(string Name, object Data)> Events { get; } = new();
    public CaptureEngine Engine { get; }

    public Bench() => Engine = new CaptureEngine((name, data) =>
    {
        Events.Enqueue((name, data));
        return Task.CompletedTask;
    }, new HostLog());

    public static RecordingSettings Settings(string profile = "cpu", int seconds = 30) =>
        RecordingSettings.Default with { Profile = profile, DurationSeconds = seconds };

    public SessionStartParams Attach(int pid, RecordingSettings? settings = null) =>
        new() { Mode = "attach", Pid = pid, Settings = settings ?? Settings(), SessionsDir = Dir, WorkspaceKey = "ws" };

    public SessionStartParams Launch(string dll, RecordingSettings? settings = null, string? method = null, params string[] args) => new()
    {
        Mode = "launch", ExePath = dll, Args = ["--out", Path.Combine(Dir, "expected"), .. args], Method = method,
        Settings = settings ?? Settings(), SessionsDir = Dir, WorkspaceKey = "ws",
    };

    public async Task<SessionInfo> RunAsync(SessionStartParams p)
    {
        var recording = await Engine.StartAsync(p, CancellationToken.None);
        return await recording.Completion.WaitAsync(TimeSpan.FromSeconds(90));
    }

    public string Trace(SessionInfo s) => Path.Combine(Dir, "ws", s.SessionId, SessionStore.TraceFile);
    public string[] States => Events.Select(e => e.Data).OfType<SessionStateData>().Select(s => s.State).ToArray();

    public async ValueTask DisposeAsync()
    {
        await Engine.DisposeAsync();
        if (Directory.Exists(Dir)) Directory.Delete(Dir, recursive: true);
    }
}

/// <summary>Smoke reading with TraceEvent: proves the file opens and holds what a profile promises. No analysis.</summary>
internal sealed class TraceFacts
{
    public int Samples;
    public int Exceptions;
    public int Contentions;
    public int Allocations;
    public int CounterBatches;
    public int LoaderEvents;
    public int GcStarts;
    public long Lost;
    public HashSet<string> RundownMethods = [];
    public HashSet<string> JittedMethods = [];

    public static TraceFacts Read(string path)
    {
        var f = new TraceFacts();
        using var source = new EventPipeEventSource(path);
        var rundown = new ClrRundownTraceEventParser(source);
        rundown.MethodDCStopVerbose += e => f.RundownMethods.Add(e.MethodName);
        source.Clr.MethodJittingStarted += e => f.JittedMethods.Add(e.MethodName);
        source.Clr.MethodLoadVerbose += e => f.JittedMethods.Add(e.MethodName);
        source.Clr.ExceptionStart += _ => f.Exceptions++;
        source.Clr.ContentionStart += _ => f.Contentions++;
        source.Clr.GCStart += _ => f.GcStarts++;
        source.Clr.GCAllocationTick += _ => f.Allocations++;
        source.Clr.LoaderModuleLoad += _ => f.LoaderEvents++;
        source.Dynamic.All += e =>
        {
            if (e.ProviderName == CaptureProfiles.SampleProfiler) f.Samples++;
            else if (e.ProviderName == CaptureProfiles.Counters) f.CounterBatches++;
            // AllocationSampled (.NET 10+) has no typed parser in TraceEvent yet.
            else if (e.ProviderName == CaptureProfiles.Runtime && (int)e.ID == 303) f.Allocations++;
        };
        source.UnhandledEvents += e =>
        {
            if (e.ProviderName == CaptureProfiles.SampleProfiler) f.Samples++;
            else if (e.ProviderName == CaptureProfiles.Runtime && (int)e.ID == 303) f.Allocations++;
        };
        source.Process();
        f.Lost = source.EventsLost;
        return f;
    }
}

using System.Runtime.InteropServices;
using System.Text.Json;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;

namespace ProfilerHost.Core;

/// <summary>Binds the message types of this host version to the protocol server.</summary>
public static class HostService
{
    public static ProtocolServer Create(Stream input, Stream output, HostLog log)
    {
        var server = new ProtocolServer(input, output, log);
        server.Register("hello", (p, _) => Task.FromResult<object>(Hello(Read<HelloParams>(p))));
        server.Register("env.check", async (p, ct) =>
        {
            var q = p is null ? null : Read<EnvCheckParams>(p);
            var result = await EnvCheck.RunAsync(q?.DataDir, ct).ConfigureAwait(false);
            return q?.Pid is { } pid ? result with { Warnings = [.. result.Warnings, .. SnapshotWarnings(pid, result)] } : result;
        });
        server.Register("listProcesses", async (_, ct) => await Processes.ListAsync(ct).ConfigureAwait(false));
        server.Register("host.log", (p, _) => Task.FromResult<object>(log.Read(p is null ? 100 : Read<HostLogParams>(p).Limit ?? 100)));
        // One gate: recording, analysis and (later) snapshots never run at the same time.
        var gate = new HeavyWorkGate();
        var engine = new CaptureEngine(server.EmitAsync, log, gate);
        server.BusyWhen(() => engine.Busy);
        RegisterCapture(server, engine);
        var cpuService = new CpuService(gate, server.EmitAsync, log);
        var heapService = new SnapshotService(gate, server.EmitAsync, log);
        RegisterAnalysis(server, cpuService);
        RegisterHeap(server, heapService);
        server.Register("insights.list", async (p, ct) =>
        {
            var q = Read<Insights.InsightsParams>(p);
            var input = await cpuService.BuildInsightInputAsync(q, ProtocolServer.CurrentRequestId, ct).ConfigureAwait(false);
            await Insights.InsightInputBuilder.AddSnapshotAsync(input, heapService, q, ProtocolServer.CurrentRequestId, ct).ConfigureAwait(false);
            return Insights.InsightEngine.Run(input, q.Level, q.Suppressed);
        });
        return server;
    }

    private static void RegisterCapture(ProtocolServer server, CaptureEngine engine)
    {
        server.OnShutdown(() => engine.DisposeAsync().AsTask());
        server.Register("session.start", async (p, ct) =>
        {
            var recording = await engine.StartAsync(Read<SessionStartParams>(p), ct).ConfigureAwait(false);
            return new SessionStartResult(recording.SessionId, recording.Pid);
        });
        server.Register("session.stop", async (p, ct) => new SessionResult(await engine.StopAsync(Read<SessionRefParams>(p).SessionId, ct).ConfigureAwait(false)));
        server.Register("session.list", (p, _) =>
        {
            var q = Read<SessionListParams>(p);
            return Task.FromResult<object>(SessionStore.List(q.SessionsDir, q.WorkspaceKey, q.Offset, q.Limit));
        });
        server.Register("session.open", (p, _) =>
        {
            var q = Read<SessionRefParams>(p);
            return Task.FromResult<object>(new SessionResult(SessionStore.Open(q.SessionsDir ?? "", q.WorkspaceKey ?? "", q.SessionId)));
        });
        server.Register("session.delete", (p, _) =>
        {
            engine.Delete(Read<SessionRefParams>(p));
            return Task.FromResult<object>(new EmptyResult());
        });
        server.Register("live.subscribe", async (p, ct) => new LiveSubscribeResult(await engine.SubscribeAsync(Read<LiveSubscribeParams>(p), ct).ConfigureAwait(false)));
        server.Register("live.unsubscribe", async (p, _) =>
        {
            await engine.UnsubscribeAsync(Read<LiveUnsubscribeParams>(p).SubscriptionId).ConfigureAwait(false);
            return new EmptyResult();
        });
    }

    private static void RegisterAnalysis(ProtocolServer server, CpuService cpu)
    {
        server.OnShutdown(() =>
        {
            cpu.Dispose();
            return Task.CompletedTask;
        });
        server.Register("analyze.start", async (p, ct) => await cpu.AnalyzeAsync(Read<SessionRefParams>(p), ProtocolServer.CurrentRequestId, ct).ConfigureAwait(false));
        server.Register("query", async (p, ct) => await cpu.QueryAsync(Read<QueryParams>(p), ProtocolServer.CurrentRequestId, ct).ConfigureAwait(false));
        server.Register("symbols.resolve", async (p, ct) => await cpu.ResolveAsync(Read<SymbolsParams>(p), ProtocolServer.CurrentRequestId, ct).ConfigureAwait(false));
    }

    /// <summary>`env.check { pid }`: would a heap snapshot of this process fit?</summary>
    private static IReadOnlyList<ErrorInfo> SnapshotWarnings(int pid, EnvCheckResult env)
    {
        try
        {
            using var process = System.Diagnostics.Process.GetProcessById(pid);
            return SnapshotService.Preflight(process.WorkingSet64, env.Ram.AvailableBytes > 0 ? env.Ram.AvailableBytes : null,
                env.Disk?.FreeBytes, typesOnly: false, dump: !OperatingSystem.IsWindows());
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception)
        {
            return [ErrorCatalog.Create("E_TARGET_NOT_FOUND", $"No process with id {pid}.")];
        }
    }

    private static void RegisterHeap(ProtocolServer server, SnapshotService heap)
    {
        server.OnShutdown(() =>
        {
            heap.Dispose();
            return Task.CompletedTask;
        });
        server.Register("snapshot.take", async (p, ct) => await heap.TakeAsync(Read<SnapshotTakeParams>(p), ProtocolServer.CurrentRequestId, ct).ConfigureAwait(false));
        server.Register("snapshot.list", (p, _) => Task.FromResult<object>(SnapshotService.List(Read<HeapParams>(p))));
        server.Register("snapshot.delete", async (p, ct) => await heap.DeleteAsync(Read<HeapParams>(p), ct).ConfigureAwait(false));
        server.Register("snapshot.rename", (p, _) => Task.FromResult<object>(SnapshotService.Rename(Read<HeapParams>(p))));
        foreach (var type in new[] { "heap.summary", "heap.types", "heap.instances", "heap.object", "heap.diff", "heap.trend",
                     "heap.paths", "heap.dominators", "heap.retainedByType", "heap.topRetained", "heap.findings", "heap.leakCandidates" })
            server.Register(type, (p, ct) => heap.QueryAsync(type, Read<HeapParams>(p), ct, ProtocolServer.CurrentRequestId));
    }

    public static HelloResult Hello(HelloParams p)
    {
        if (p.ProtocolMin > ProtocolInfo.Version || p.ProtocolMax < ProtocolInfo.MinVersion)
            throw new ProtocolException("E_PROTOCOL_VERSION", $"The IDE speaks protocol {p.ProtocolMin}–{p.ProtocolMax}, the host {ProtocolInfo.MinVersion}–{ProtocolInfo.Version}.");
        return new HelloResult(
            ProtocolInfo.HostVersion,
            Math.Min(p.ProtocolMax, ProtocolInfo.Version),
            Environment.Version.ToString(),
            RuntimeInformation.ProcessArchitecture.ToString().ToLowerInvariant(),
            OperatingSystem.IsWindows() ? "windows" : OperatingSystem.IsMacOS() ? "macos" : "linux",
            Environment.ProcessId,
            ProtocolInfo.Capabilities);
    }

    private static T Read<T>(JsonElement? parameters) =>
        parameters is { ValueKind: JsonValueKind.Object } p && p.Deserialize<T>(Json.Options) is { } value
            ? value
            : throw new ProtocolException("E_BAD_REQUEST", "Missing `params`.");
}

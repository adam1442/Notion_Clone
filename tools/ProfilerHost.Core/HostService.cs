using System.Runtime.InteropServices;
using System.Text.Json;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Capture;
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
        server.Register("env.check", async (p, ct) => await EnvCheck.RunAsync(p is null ? null : Read<EnvCheckParams>(p).DataDir, ct).ConfigureAwait(false));
        server.Register("listProcesses", async (_, ct) => await Processes.ListAsync(ct).ConfigureAwait(false));
        server.Register("host.log", (p, _) => Task.FromResult<object>(log.Read(p is null ? 100 : Read<HostLogParams>(p).Limit ?? 100)));
        // One gate: recording, analysis and (later) snapshots never run at the same time.
        var gate = new HeavyWorkGate();
        RegisterCapture(server, new CaptureEngine(server.EmitAsync, log, gate));
        RegisterAnalysis(server, new CpuService(gate, server.EmitAsync, log));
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

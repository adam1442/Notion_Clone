using System.Runtime.InteropServices;
using System.Text.Json;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core;

/// <summary>Binds the message types of this host version to the protocol server.</summary>
public static class HostService
{
    public static ProtocolServer Create(Stream input, Stream output, HostLog log)
    {
        var server = new ProtocolServer(input, output, log);
        server.Register("hello", (p, _) => Task.FromResult<object>(Hello(Read<HelloParams>(p))));
        server.Register("env.check", async (p, ct) => await EnvCheck.RunAsync(p is null ? null : Read<EnvCheckParams>(p).DataDir, ct).ConfigureAwait(false));
        server.Register("listProcesses", (_, ct) => Task.FromResult<object>(Processes.List(ct)));
        server.Register("host.log", (p, _) => Task.FromResult<object>(log.Read(p is null ? 100 : Read<HostLogParams>(p).Limit ?? 100)));
        return server;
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

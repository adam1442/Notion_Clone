using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace ProfilerHost.Core.Protocol;

/// <summary>Wire contract of docs/profiler/PROTOCOL.md. The TypeScript mirror is src/features/profiler/host/protocol.ts.</summary>
public static class ProtocolInfo
{
    public const int Version = 1;
    public const int MinVersion = 1;
    public const int MaxLineBytes = 1024 * 1024;
    public const string HostVersion = "0.2.0";

    /// <summary>Implemented features only: the client must not call anything that is not listed here.</summary>
    public static readonly string[] Capabilities = [
        "cancel", "env.check", "listProcesses", "host.log",
        "session.start", "session.stop", "session.list", "session.open", "session.delete", "live.subscribe", "live.unsubscribe",
        "analyze.start", "query", "symbols.resolve", "insights.list",
        "snapshot.take", "snapshot.list", "snapshot.delete", "snapshot.rename",
        "heap.summary", "heap.types", "heap.instances", "heap.object", "heap.diff", "heap.trend",
    ];

    /// <summary>Message types that PROTOCOL.md defines but this host version does not implement yet.</summary>
    public static readonly string[] Planned =
    [
        "analyze.cancel",
    ];
}

public static class Json
{
    public static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DictionaryKeyPolicy = null,
        // Persian file names stay readable; output goes to a pipe, never into HTML.
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        DefaultIgnoreCondition = JsonIgnoreCondition.Never,
        Converters = { new JsonStringEnumConverter(JsonNamingPolicy.CamelCase) },
    };
}

public sealed record RequestEnvelope(int V, long Id, string Type, JsonElement? Params);
public sealed record ResponseEnvelope(int V, long? Id, bool Ok, object? Result, ErrorInfo? Error);
public sealed record EventEnvelope(int V, string Event, object? Data);
public sealed record ErrorInfo(string Code, string Message, string Hint);

public sealed record ClientInfo(string Name, string Version);
public sealed record HelloParams(int ProtocolMin, int ProtocolMax, ClientInfo Client);
public sealed record HelloResult(string HostVersion, int ProtocolVersion, string RuntimeVersion, string Arch, string Os, int Pid, string[] Capabilities);

public sealed record EnvCheckParams(string? DataDir, [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Pid = null);
public sealed record RamInfo(long TotalBytes, long AvailableBytes, bool Estimate);
public sealed record DiskInfo(string Path, long FreeBytes, long TotalBytes);
public sealed record RuntimeInfo(string Name, string Version, string Path);
public sealed record EnvCheckResult(RamInfo Ram, DiskInfo? Disk, IReadOnlyList<RuntimeInfo> Runtimes, bool DotnetFound, string HostArch, IReadOnlyList<ErrorInfo> Warnings);

public sealed record ProcessEntry(int Pid, string Name, string? CommandLine, string? Arch, string? RuntimeVersion, bool IsHost);
public sealed record ListProcessesResult(IReadOnlyList<ProcessEntry> Processes, bool Truncated);

public sealed record HostLogParams(int? Limit);
public sealed record LogLine(long TMs, string Level, string Message);
public sealed record HostLogResult(IReadOnlyList<LogLine> Lines, long Dropped);

public sealed record CancelParams(long TargetId);
public sealed record CancelResult(bool Cancelled);
public sealed record EmptyResult;

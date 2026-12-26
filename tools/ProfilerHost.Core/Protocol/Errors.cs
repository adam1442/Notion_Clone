namespace ProfilerHost.Core.Protocol;

/// <summary>Error codes and their user-facing hints. Must equal golden/errors.json (checked by both test suites).</summary>
public static class ErrorCatalog
{
    public static readonly IReadOnlyDictionary<string, string> Hints = new Dictionary<string, string>
    {
        ["E_BAD_REQUEST"] = "This is a bug in the profiler. Restart the profiler and try again.",
        ["E_UNKNOWN_TYPE"] = "The profiler and the IDE do not match. Reinstall or update Kekenik Code.",
        ["E_NOT_IMPLEMENTED"] = "This feature is not available in this version yet.",
        ["E_PROTOCOL_VERSION"] = "Update Kekenik Code so the IDE and the profiler have the same version.",
        ["E_TOO_LARGE"] = "Ask for less data: choose a shorter time range or fewer rows.",
        ["E_BUSY"] = "Wait for the current task to finish, or cancel it.",
        ["E_CANCELLED"] = "You cancelled this task.",
        ["E_TIMEOUT"] = "The profiler took too long. Try a shorter recording.",
        ["E_INTERNAL"] = "Something went wrong inside the profiler. See the profiler log for details.",
        ["E_DISABLED"] = "Turn the profiler on in Settings ▸ Tools ▸ Profiler.",
        ["E_NOT_TRUSTED"] = "Profiling runs your project’s code. Trust this folder first.",
        ["E_HOST_MISSING"] = "The profiler component is not installed. Set its path in Settings ▸ Tools ▸ Profiler.",
        ["E_HOST_EXITED"] = "The profiler stopped unexpectedly. Start it again.",
        ["E_TARGET_NOT_FOUND"] = "The app is not running any more. Start it and pick it again.",
        ["E_TARGET_EXITED"] = "Your app closed while the profiler was reading it. Data recorded before that is kept.",
        ["E_NOT_DOTNET"] = "Only .NET apps can be profiled.",
        ["E_ACCESS_DENIED"] = "The app runs as another user or as administrator. Run it the same way as Kekenik Code.",
        ["E_ARCH_MISMATCH"] = "The app and the profiler use different CPU types (x86, x64, Arm64). Build the app for the same type.",
        ["E_UNSUPPORTED_RUNTIME"] = "Only .NET 6 or newer can be profiled. .NET Framework is not supported.",
        ["E_LOW_MEMORY"] = "Your PC is low on memory. Close other programs and try again.",
        ["E_LOW_DISK"] = "Your disk is almost full. Delete old profiler sessions or free some space.",
        ["E_LIMIT_REACHED"] = "A safety limit stopped the recording. The data recorded up to that point is kept.",
        ["E_SESSION_NOT_FOUND"] = "This session was deleted. Pick another one or record again.",
        ["E_SESSION_CORRUPT"] = "This session file is damaged. Record again.",
        ["E_SNAPSHOT_FAILED"] = "The memory snapshot could not be taken. Try again; see the profiler log for details.",
        ["E_SNAPSHOT_NOT_FOUND"] = "This snapshot was deleted. Take a new one.",
        ["E_SNAPSHOT_CORRUPT"] = "This snapshot file is damaged. Take a new one.",
        ["E_PARTIAL"] = "Only part of the data could be read, so some numbers are incomplete.",
    };

    public static ErrorInfo Create(string code, string message) =>
        new(code, message, Hints.TryGetValue(code, out var hint) ? hint : Hints["E_INTERNAL"]);
}

public sealed class ProtocolException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}

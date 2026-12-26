using System.Buffers.Binary;
using System.ComponentModel;
using System.Diagnostics;
using System.IO.Pipes;
using System.Net.Sockets;
using System.Reflection.Metadata;
using System.Reflection.PortableExecutable;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Capture;

public sealed record IpcProcessInfo(long Pid, string CommandLine, string Os, string Arch, string EntryAssembly, string ClrVersion);

/// <summary>
/// The `ProcessInfo2` command of the diagnostics IPC protocol (.NET 6+). Microsoft.Diagnostics.NETCore.Client keeps it
/// internal, so the few bytes are written here.
/// https://github.com/dotnet/diagnostics/blob/main/documentation/design-docs/ipc-protocol.md
/// </summary>
public static class DiagnosticsIpc
{
    private static readonly byte[] Magic = "DOTNET_IPC_V1\0"u8.ToArray();
    private const byte ProcessCommandSet = 0x04, ProcessInfo2 = 0x04, ServerCommandSet = 0xFF;

    public static string? Endpoint(int pid)
    {
        if (OperatingSystem.IsWindows())
        {
            var name = $"dotnet-diagnostic-{pid}";
            return Directory.EnumerateFiles(@"\\.\pipe\").Any(p => p.EndsWith("\\" + name, StringComparison.Ordinal)) ? name : null;
        }
        try
        {
            return Directory.EnumerateFiles(Path.GetTempPath(), $"dotnet-diagnostic-{pid}-*-socket")
                .OrderByDescending(File.GetLastWriteTimeUtc).FirstOrDefault();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>Null when the runtime does not know the command (older than .NET 6).</summary>
    public static async Task<IpcProcessInfo?> GetProcessInfoAsync(int pid, CancellationToken ct = default, int timeoutMs = 3000)
    {
        var endpoint = Endpoint(pid) ?? throw new ProtocolException("E_NOT_DOTNET", $"Process {pid} has no .NET diagnostics port.");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(timeoutMs);
        try
        {
            await using var stream = await ConnectAsync(endpoint, timeout.Token).ConfigureAwait(false);
            var request = new byte[20];
            Magic.CopyTo(request, 0);
            BinaryPrimitives.WriteUInt16LittleEndian(request.AsSpan(14), 20);
            request[16] = ProcessCommandSet;
            request[17] = ProcessInfo2;
            await stream.WriteAsync(request, timeout.Token).ConfigureAwait(false);
            var header = new byte[20];
            await stream.ReadExactlyAsync(header, timeout.Token).ConfigureAwait(false);
            var size = BinaryPrimitives.ReadUInt16LittleEndian(header.AsSpan(14));
            if (!header.AsSpan(0, 14).SequenceEqual(Magic) || header[16] != ServerCommandSet || size < 20) throw new IOException("Invalid IPC answer.");
            if (header[17] != 0) return null;
            var payload = new byte[size - 20];
            await stream.ReadExactlyAsync(payload, timeout.Token).ConfigureAwait(false);
            return Parse(payload);
        }
        catch (UnauthorizedAccessException e) { throw new ProtocolException("E_ACCESS_DENIED", e.Message); }
        catch (SocketException e) when (e.SocketErrorCode == SocketError.AccessDenied) { throw new ProtocolException("E_ACCESS_DENIED", e.Message); }
        catch (Exception e) when (e is IOException or SocketException or ArgumentException)
        {
            throw new ProtocolException("E_TARGET_NOT_FOUND", $"Could not talk to process {pid}: {e.Message}");
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new ProtocolException("E_TARGET_NOT_FOUND", $"Process {pid} did not answer within {timeoutMs} ms.");
        }
    }

    public static IpcProcessInfo Parse(ReadOnlySpan<byte> payload)
    {
        var offset = 24; // uint64 pid + 16 byte runtime cookie
        var pid = BinaryPrimitives.ReadInt64LittleEndian(payload);
        return new IpcProcessInfo(pid, Next(payload), Next(payload), Next(payload), Next(payload), Next(payload));

        string Next(ReadOnlySpan<byte> data)
        {
            var chars = BinaryPrimitives.ReadInt32LittleEndian(data[offset..]);
            offset += 4;
            var text = Encoding.Unicode.GetString(data.Slice(offset, checked(chars * 2))).TrimEnd('\0');
            offset += chars * 2;
            return text;
        }
    }

    private static async Task<Stream> ConnectAsync(string endpoint, CancellationToken ct)
    {
        if (OperatingSystem.IsWindows())
        {
            var pipe = new NamedPipeClientStream(".", endpoint, PipeDirection.InOut, PipeOptions.Asynchronous);
            await pipe.ConnectAsync(ct).ConfigureAwait(false);
            return pipe;
        }
        var socket = new Socket(AddressFamily.Unix, SocketType.Stream, ProtocolType.Unspecified);
        try { await socket.ConnectAsync(new UnixDomainSocketEndPoint(endpoint), ct).ConfigureAwait(false); }
        catch { socket.Dispose(); throw; }
        return new NetworkStream(socket, ownsSocket: true);
    }
}

public sealed record AssemblyFacts(string? Tfm, string Configuration, string? Arch);

public static class TargetInspector
{
    public const int MinTargetMajor = EnvCheck.MinTargetMajor;

    public static string HostArch => RuntimeInformation.ProcessArchitecture.ToString().ToLowerInvariant();

    /// <summary>Major version of "8.0.11", "11.0.0-preview.1", ".NETCoreApp,Version=v8.0"; null when unknown.</summary>
    public static int? Major(string? version)
    {
        if (string.IsNullOrEmpty(version)) return null;
        var v = version.IndexOf("Version=v", StringComparison.Ordinal);
        if (v >= 0) version = version[(v + "Version=v".Length)..];
        var dot = version.IndexOf('.');
        return int.TryParse(dot < 0 ? version : version[..dot], out var major) ? major : null;
    }

    public static void EnsureSupported(int? major, string? arch, string what)
    {
        if (major is < MinTargetMajor)
            throw new ProtocolException("E_UNSUPPORTED_RUNTIME", $"{what} uses .NET {major}; .NET {MinTargetMajor} or newer is needed.");
        if (arch is not null && arch != HostArch)
            throw new ProtocolException("E_ARCH_MISMATCH", $"{what} is {arch} but the profiler is {HostArch}.");
    }

    /// <summary>The managed assembly behind an apphost (`App.exe` / `App` → `App.dll`), or the path itself.</summary>
    public static string? ManagedAssembly(string path)
    {
        if (path.EndsWith(".dll", StringComparison.OrdinalIgnoreCase)) return path;
        var sibling = path.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) ? path[..^4] + ".dll" : path + ".dll";
        return File.Exists(sibling) ? sibling : null;
    }

    /// <summary>TFM, Debug/Release and CPU type from the files on disk. Never throws; unknown = null / "unknown".</summary>
    public static AssemblyFacts Inspect(string? path)
    {
        string? tfm = null, arch = null;
        var configuration = "unknown";
        if (path is null) return new(tfm, configuration, arch);
        try
        {
            arch = ExecutableArch(path);
            if (ManagedAssembly(path) is { } dll)
            {
                using var file = new FileStream(dll, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
                using var pe = new PEReader(file);
                if (pe.HasMetadata)
                {
                    var metadata = pe.GetMetadataReader();
                    configuration = "release"; // no DebuggableAttribute = optimised
                    foreach (var handle in metadata.GetAssemblyDefinition().GetCustomAttributes())
                    {
                        var attribute = metadata.GetCustomAttribute(handle);
                        var name = AttributeName(metadata, attribute);
                        var blob = metadata.GetBlobReader(attribute.Value);
                        if (blob.Length < 4) continue;
                        blob.ReadUInt16(); // prolog
                        if (name == "TargetFrameworkAttribute") tfm = ShortTfm(blob.ReadSerializedString());
                        else if (name == "DebuggableAttribute")
                        {
                            // (DebuggingModes) has 8 bytes in total; (bool tracking, bool disableOptimizer) has 6.
                            bool disabled;
                            if (blob.Length >= 8) disabled = (blob.ReadInt32() & 0x100) != 0;
                            else
                            {
                                blob.ReadBoolean(); // JIT tracking says nothing about optimisation
                                disabled = blob.ReadBoolean();
                            }
                            if (disabled) configuration = "debug";
                        }
                    }
                }
            }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or BadImageFormatException or ArgumentException or InvalidOperationException) { /* unknown */ }
        return new(tfm, configuration, arch);
    }

    private static string AttributeName(MetadataReader metadata, CustomAttribute attribute)
    {
        if (attribute.Constructor.Kind != HandleKind.MemberReference) return "";
        var member = metadata.GetMemberReference((MemberReferenceHandle)attribute.Constructor);
        return member.Parent.Kind == HandleKind.TypeReference
            ? metadata.GetString(metadata.GetTypeReference((TypeReferenceHandle)member.Parent).Name)
            : "";
    }

    /// <summary>".NETCoreApp,Version=v8.0" → "net8.0"; other frameworks are returned as they are.</summary>
    public static string? ShortTfm(string? framework) =>
        framework is not null && framework.StartsWith(".NETCoreApp,Version=v", StringComparison.Ordinal)
            ? (Major(framework) >= 5 ? "net" : "netcoreapp") + framework[".NETCoreApp,Version=v".Length..]
            : framework;

    /// <summary>CPU type of a native executable (PE or ELF). Managed dlls run under `dotnet`, so null.</summary>
    public static string? ExecutableArch(string path)
    {
        if (path.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) || !File.Exists(path)) return null;
        using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        Span<byte> head = stackalloc byte[64];
        if (file.ReadAtLeast(head, 64, false) < 64) return null;
        if (head[..4].SequenceEqual("\u007fELF"u8))
            return (head[18] | (head[19] << 8)) switch { 62 => "x64", 183 => "arm64", 3 => "x86", 40 => "arm", _ => null };
        if (head[0] != 'M' || head[1] != 'Z') return null;
        file.Position = BinaryPrimitives.ReadInt32LittleEndian(head[60..]);
        Span<byte> pe = stackalloc byte[6];
        if (file.ReadAtLeast(pe, 6, false) < 6) return null;
        return BinaryPrimitives.ReadUInt16LittleEndian(pe[4..]) switch { 0x8664 => "x64", 0xAA64 => "arm64", 0x14C => "x86", 0x1C4 => "arm", _ => null };
    }

    /// <summary>Major runtime version a build output asks for, from `App.runtimeconfig.json`.</summary>
    public static int? RequestedMajor(string path)
    {
        var dll = ManagedAssembly(path);
        if (dll is null) return null;
        var config = Path.ChangeExtension(dll, ".runtimeconfig.json");
        try
        {
            if (!File.Exists(config)) return Major(Inspect(path).Tfm?.Replace("netcoreapp", "").Replace("net", ""));
            using var json = JsonDocument.Parse(File.ReadAllText(config));
            var tfm = json.RootElement.GetProperty("runtimeOptions").GetProperty("tfm").GetString();
            return Major(tfm?.Replace("netcoreapp", "").Replace("net", ""));
        }
        catch (Exception e) when (e is IOException or JsonException or KeyNotFoundException or InvalidOperationException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>Everything session.json records about a running target; throws the protocol error that explains a refusal.</summary>
    public static async Task<(Store.TargetInfo Target, Process Process)> AttachAsync(int pid, CancellationToken ct)
    {
        if (pid == Environment.ProcessId) throw new ProtocolException("E_BAD_REQUEST", "The profiler cannot record itself.");
        Process process;
        try
        {
            process = Process.GetProcessById(pid);
            if (process.HasExited) throw new ProtocolException("E_TARGET_NOT_FOUND", $"Process {pid} has exited.");
        }
        catch (ArgumentException) { throw new ProtocolException("E_TARGET_NOT_FOUND", $"No process with id {pid}."); }
        catch (Win32Exception e) { throw new ProtocolException("E_ACCESS_DENIED", e.Message); }
        catch (InvalidOperationException e) { throw new ProtocolException("E_TARGET_NOT_FOUND", e.Message); }

        var info = await DiagnosticsIpc.GetProcessInfoAsync(pid, ct).ConfigureAwait(false)
            ?? throw new ProtocolException("E_UNSUPPORTED_RUNTIME", $"Process {pid} runs a runtime older than .NET 6.");
        // A reused process id would answer for another process.
        if (info.Pid != pid && !OperatingSystem.IsLinux()) throw new ProtocolException("E_TARGET_NOT_FOUND", $"Process id {pid} now belongs to another process.");
        var (commandLine, arch) = Processes.Describe(pid);
        arch ??= info.Arch.ToLowerInvariant() is var a && a is "x64" or "x86" or "arm64" ? a : null;
        EnsureSupported(Major(info.ClrVersion), arch, $"Process {pid}");

        var exePath = EntryPath(process, commandLine ?? info.CommandLine, info.EntryAssembly);
        var facts = Inspect(exePath);
        return (new Store.TargetInfo(pid, info.EntryAssembly.Length > 0 ? info.EntryAssembly : process.ProcessName, commandLine ?? info.CommandLine, exePath?.Replace('\\', '/'), arch,
            facts.Tfm, info.ClrVersion.Split('+')[0], facts.Configuration), process);
    }

    private static string? EntryPath(Process process, string commandLine, string entryAssembly)
    {
        try
        {
            var main = process.MainModule?.FileName;
            if (main is not null && !Path.GetFileNameWithoutExtension(main).Equals("dotnet", StringComparison.OrdinalIgnoreCase)) return main;
        }
        catch (Exception e) when (e is Win32Exception or InvalidOperationException) { /* fall back to the command line */ }
        // `dotnet path/App.dll …`: find the argument that names the entry assembly (paths may contain spaces).
        var needle = entryAssembly + ".dll";
        var end = commandLine.IndexOf(needle, StringComparison.OrdinalIgnoreCase);
        if (end < 0) return null;
        var text = commandLine[..(end + needle.Length)].Replace("\"", "");
        for (var start = text.IndexOf(' '); start >= 0; start = text.IndexOf(' ', start + 1))
        {
            var candidate = text[(start + 1)..].Trim();
            if (Path.IsPathFullyQualified(candidate) && File.Exists(candidate)) return candidate;
        }
        return null;
    }
}

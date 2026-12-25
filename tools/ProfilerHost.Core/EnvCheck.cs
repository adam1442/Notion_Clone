using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core;

/// <summary>`env.check`: can this machine record and analyse right now?</summary>
public static partial class EnvCheck
{
    public const long LowMemoryBytes = 700L * 1024 * 1024;
    public const long LowDiskBytes = 1024L * 1024 * 1024;
    public const int MinTargetMajor = 10;

    [GeneratedRegex(@"^(?<name>\S+)\s+(?<version>\d+\.\d+\.\d+\S*)\s+\[(?<path>.+)\]\s*$")]
    private static partial Regex RuntimeLine();

    public static IReadOnlyList<RuntimeInfo> ParseRuntimes(string output) =>
        output.Split('\n')
            .Select(l => RuntimeLine().Match(l.TrimEnd('\r')))
            .Where(m => m.Success)
            .Select(m => new RuntimeInfo(m.Groups["name"].Value, m.Groups["version"].Value, m.Groups["path"].Value.Replace('\\', '/')))
            .ToArray();

    public static bool HasProfilableRuntime(IEnumerable<RuntimeInfo> runtimes) =>
        runtimes.Any(r => r.Name == "Microsoft.NETCore.App" && int.TryParse(r.Version.Split('.')[0], out var major) && major >= MinTargetMajor);

    public static IReadOnlyList<ErrorInfo> Warnings(RamInfo ram, DiskInfo? disk, bool dotnetFound, IReadOnlyList<RuntimeInfo> runtimes)
    {
        var list = new List<ErrorInfo>();
        if (ram.AvailableBytes < LowMemoryBytes)
            list.Add(ErrorCatalog.Create("E_LOW_MEMORY", $"Only about {ram.AvailableBytes / (1024 * 1024)} MB of memory is free."));
        if (disk is not null && disk.FreeBytes < LowDiskBytes)
            list.Add(ErrorCatalog.Create("E_LOW_DISK", $"Only {disk.FreeBytes / (1024 * 1024)} MB of disk space is free."));
        if (!dotnetFound)
            list.Add(ErrorCatalog.Create("E_UNSUPPORTED_RUNTIME", "The `dotnet` command was not found."));
        else if (!HasProfilableRuntime(runtimes))
            list.Add(ErrorCatalog.Create("E_UNSUPPORTED_RUNTIME", $"No .NET {MinTargetMajor} or newer runtime is installed."));
        return list;
    }

    /// <summary>
    /// Physical (or container-limited) memory as the .NET GC sees it. The load figure is refreshed by a tiny gen0
    /// collection and is rounded by the runtime, hence <c>Estimate = true</c>.
    /// </summary>
    public static RamInfo ReadRam()
    {
        GC.Collect(0);
        var info = GC.GetGCMemoryInfo();
        var total = info.TotalAvailableMemoryBytes;
        return new RamInfo(total, Math.Max(0, total - info.MemoryLoadBytes), true);
    }

    public static DiskInfo? ReadDisk(string? dataDir)
    {
        if (string.IsNullOrWhiteSpace(dataDir)) return null;
        try
        {
            var path = Path.GetFullPath(dataDir);
            while (!Directory.Exists(path) && Path.GetDirectoryName(path) is { Length: > 0 } parent) path = parent;
            var drive = new DriveInfo(OperatingSystem.IsWindows() ? Path.GetPathRoot(path)! : path);
            return new DiskInfo(dataDir.Replace('\\', '/'), drive.AvailableFreeSpace, drive.TotalSize);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or ArgumentException or NotSupportedException)
        {
            return null; // e.g. a UNC share: "unknown", not zero
        }
    }

    private static IEnumerable<string> DotnetCandidates()
    {
        var exe = OperatingSystem.IsWindows() ? "dotnet.exe" : "dotnet";
        if (Environment.GetEnvironmentVariable("DOTNET_HOST_PATH") is { Length: > 0 } host) yield return host;
        if (Environment.GetEnvironmentVariable("DOTNET_ROOT") is { Length: > 0 } root) yield return Path.Combine(root, exe);
        yield return exe; // PATH
        // The runtime we are running on: <root>/shared/Microsoft.NETCore.App/<version>/
        yield return Path.GetFullPath(Path.Combine(RuntimeEnvironment.GetRuntimeDirectory(), "..", "..", "..", exe));
    }

    public static async Task<(bool Found, IReadOnlyList<RuntimeInfo> Runtimes)> ListRuntimesAsync(CancellationToken ct)
    {
        foreach (var candidate in DotnetCandidates())
        {
            try
            {
                var start = new ProcessStartInfo(candidate, "--list-runtimes")
                {
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    RedirectStandardInput = true, // never hand the protocol pipe to a child
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    StandardOutputEncoding = Encoding.UTF8,
                };
                using var process = Process.Start(start);
                if (process is null) continue;
                using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
                timeout.CancelAfter(TimeSpan.FromSeconds(10));
                try
                {
                    var stderr = process.StandardError.ReadToEndAsync(timeout.Token);
                    var stdout = await process.StandardOutput.ReadToEndAsync(timeout.Token).ConfigureAwait(false);
                    await stderr.ConfigureAwait(false);
                    await process.WaitForExitAsync(timeout.Token).ConfigureAwait(false);
                    if (process.ExitCode == 0) return (true, ParseRuntimes(stdout));
                }
                catch (OperationCanceledException)
                {
                    process.Kill(entireProcessTree: true);
                    ct.ThrowIfCancellationRequested();
                }
            }
            catch (Win32Exception) { /* not there: try the next candidate */ }
        }
        return (false, []);
    }

    public static async Task<EnvCheckResult> RunAsync(string? dataDir, CancellationToken ct)
    {
        var ram = ReadRam();
        var disk = ReadDisk(dataDir);
        var (found, runtimes) = await ListRuntimesAsync(ct).ConfigureAwait(false);
        return new EnvCheckResult(ram, disk, runtimes, found, RuntimeInformation.ProcessArchitecture.ToString().ToLowerInvariant(), Warnings(ram, disk, found, runtimes));
    }
}

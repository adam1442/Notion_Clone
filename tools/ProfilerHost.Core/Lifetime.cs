using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;

namespace ProfilerHost.Core;

/// <summary>
/// Backstop for `serve`: the IDE normally stops the host (idle stop, or closing stdin). If the IDE is killed, or a pipe
/// handle is inherited and stdin never ends, the host must still not stay behind holding memory or a recording.
/// </summary>
public static partial class Lifetime
{
    /// <summary>Longer than the IDE's own idle stop (default 3 min, maximum 60).</summary>
    public static readonly TimeSpan DefaultIdle = TimeSpan.FromMinutes(65);

    /// <summary>Test and support overrides: KK_PROFILER_PARENT_PID, KK_PROFILER_IDLE_SECONDS.</summary>
    public static int? ParentPid() =>
        int.TryParse(Environment.GetEnvironmentVariable("KK_PROFILER_PARENT_PID"), out var forced) ? forced : ReadParentPid();

    public static TimeSpan IdleLimit() =>
        double.TryParse(Environment.GetEnvironmentVariable("KK_PROFILER_IDLE_SECONDS"), CultureInfo.InvariantCulture, out var s) && s > 0
            ? TimeSpan.FromSeconds(s)
            : DefaultIdle;

    /// <summary>Cancels <paramref name="stop"/> when the parent process ends or nothing happened for too long.</summary>
    public static async Task WatchAsync(int? parentPid, TimeSpan idleLimit, Func<TimeSpan> idleFor, CancellationTokenSource stop, HostLog log)
    {
        Process? parent = null;
        try { if (parentPid is > 1) parent = Process.GetProcessById(parentPid.Value); }
        catch (ArgumentException) { log.Warn("the parent process is already gone"); }
        var interval = TimeSpan.FromMilliseconds(Math.Clamp(idleLimit.TotalMilliseconds / 4, 100, 1000));
        try
        {
            while (!stop.IsCancellationRequested)
            {
                await Task.Delay(interval, stop.Token).ConfigureAwait(false);
                if (parent is not null && Gone(parent)) { log.Info("the IDE process ended: stopping"); break; }
                if (idleFor() >= idleLimit) { log.Info("idle for too long: stopping"); break; }
            }
            await stop.CancelAsync().ConfigureAwait(false);
        }
        catch (OperationCanceledException) { /* the server ended first */ }
        finally { parent?.Dispose(); }
    }

    private static bool Gone(Process parent)
    {
        try { return parent.HasExited; }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { return false; }
    }

    private static int? ReadParentPid()
    {
        try
        {
            if (OperatingSystem.IsLinux())
            {
                // "pid (name with spaces) state ppid …"
                var stat = File.ReadAllText("/proc/self/stat");
                return int.Parse(stat[(stat.LastIndexOf(')') + 1)..].Split(' ', StringSplitOptions.RemoveEmptyEntries)[1], CultureInfo.InvariantCulture);
            }
            if (OperatingSystem.IsWindows())
            {
                using var self = Process.GetCurrentProcess();
                var info = new ProcessBasicInformation();
                return NtQueryInformationProcess(self.Handle, 0, ref info, Marshal.SizeOf<ProcessBasicInformation>(), out _) == 0
                    ? (int)info.InheritedFromUniqueProcessId
                    : null;
            }
        }
        catch (Exception e) when (e is IOException or FormatException or IndexOutOfRangeException or UnauthorizedAccessException) { }
        return null;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessBasicInformation
    {
        public IntPtr ExitStatus, PebBaseAddress, AffinityMask, BasePriority, UniqueProcessId, InheritedFromUniqueProcessId;
    }

    [DllImport("ntdll.dll")]
    private static extern int NtQueryInformationProcess(IntPtr process, int infoClass, ref ProcessBasicInformation info, int length, out int returned);
}

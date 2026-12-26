using System.ComponentModel;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Runtime.Versioning;
using System.Text;
using Microsoft.Diagnostics.NETCore.Client;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core;

/// <summary>`listProcesses`: .NET processes that expose a diagnostics port for the current user.</summary>
public static class Processes
{
    private const int MaxProcesses = 200;
    private const int MaxCommandLine = 1000;

    public static async Task<ListProcessesResult> ListAsync(CancellationToken ct = default)
    {
        var pids = DiagnosticsClient.GetPublishedProcesses().Distinct().Order().ToArray();
        var list = new List<ProcessEntry>(Math.Min(pids.Length, MaxProcesses));
        foreach (var pid in pids)
        {
            ct.ThrowIfCancellationRequested();
            if (list.Count == MaxProcesses) return new ListProcessesResult(list, true);
            string name;
            try
            {
                using var process = Process.GetProcessById(pid);
                name = process.ProcessName;
            }
            catch (Exception e) when (e is ArgumentException or InvalidOperationException or Win32Exception)
            {
                continue; // exited, or a stale socket file
            }
            var (commandLine, arch) = Describe(pid);
            if (commandLine?.Length > MaxCommandLine) commandLine = commandLine[..MaxCommandLine] + "…";
            string? version = null;
            if (pid == Environment.ProcessId) version = Environment.Version.ToString();
            else
            {
                // Short timeout: a suspended or stuck process must not stall the list.
                try { version = (await Capture.DiagnosticsIpc.GetProcessInfoAsync(pid, ct, 500).ConfigureAwait(false))?.ClrVersion.Split('+')[0]; }
                catch (ProtocolException) { /* unknown */ }
            }
            list.Add(new ProcessEntry(pid, name, commandLine, arch, version, pid == Environment.ProcessId));
        }
        return new ListProcessesResult(list, false);
    }

    /// <summary>Command line and CPU architecture; null when the OS does not let us know.</summary>
    public static (string? CommandLine, string? Arch) Describe(int pid)
    {
        try
        {
            if (OperatingSystem.IsWindows()) return Windows.Describe(pid);
            if (OperatingSystem.IsLinux()) return (LinuxCommandLine(pid), LinuxArch(pid));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or EntryPointNotFoundException) { /* unknown */ }
        return (null, null);
    }

    private static string? LinuxCommandLine(int pid)
    {
        var text = Encoding.UTF8.GetString(File.ReadAllBytes($"/proc/{pid}/cmdline")).TrimEnd('\0').Replace('\0', ' ');
        return text.Length > 0 ? text : null;
    }

    private static string? LinuxArch(int pid)
    {
        Span<byte> header = stackalloc byte[20];
        using var exe = File.OpenRead($"/proc/{pid}/exe");
        exe.ReadExactly(header);
        return (header[18] | (header[19] << 8)) switch { 62 => "x64", 183 => "arm64", 3 => "x86", 40 => "arm", _ => null };
    }

    [SupportedOSPlatform("windows")]
    private static class Windows
    {
        private const uint QueryLimitedInformation = 0x1000;
        private const int ProcessCommandLineInformation = 60;

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr OpenProcess(uint access, bool inherit, int pid);

        [DllImport("kernel32.dll")]
        private static extern bool CloseHandle(IntPtr handle);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool IsWow64Process2(IntPtr process, out ushort processMachine, out ushort nativeMachine);

        [DllImport("ntdll.dll")]
        private static extern int NtQueryInformationProcess(IntPtr process, int infoClass, IntPtr buffer, int length, out int returnLength);

        public static (string? CommandLine, string? Arch) Describe(int pid)
        {
            var handle = OpenProcess(QueryLimitedInformation, false, pid);
            if (handle == IntPtr.Zero) return (null, null);
            try { return (CommandLine(handle), Arch(handle)); }
            finally { CloseHandle(handle); }
        }

        private static string? CommandLine(IntPtr handle)
        {
            NtQueryInformationProcess(handle, ProcessCommandLineInformation, IntPtr.Zero, 0, out var needed);
            if (needed <= 0 || needed > 1 << 17) return null;
            var buffer = Marshal.AllocHGlobal(needed);
            try
            {
                if (NtQueryInformationProcess(handle, ProcessCommandLineInformation, buffer, needed, out _) != 0) return null;
                // UNICODE_STRING { ushort Length; ushort MaximumLength; PWSTR Buffer; }
                var bytes = (ushort)Marshal.ReadInt16(buffer);
                var text = Marshal.ReadIntPtr(buffer, IntPtr.Size);
                return bytes == 0 || text == IntPtr.Zero ? null : Marshal.PtrToStringUni(text, bytes / 2);
            }
            finally { Marshal.FreeHGlobal(buffer); }
        }

        private static string? Arch(IntPtr handle)
        {
            if (!IsWow64Process2(handle, out var process, out var native)) return null;
            if (process != 0) return Name(process);
            // On Arm64 an emulated x64 process also reports 0, so the answer would be a guess: report unknown.
            return native == 0xAA64 ? null : Name(native);
        }

        private static string? Name(ushort machine) => machine switch { 0x8664 => "x64", 0x014c => "x86", 0xAA64 => "arm64", _ => null };
    }
}

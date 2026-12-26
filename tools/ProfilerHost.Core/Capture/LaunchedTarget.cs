using System.ComponentModel;
using System.Diagnostics;
using System.Text;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Capture;

/// <summary>
/// An app started by the profiler. Its output must never reach our stdout (that is the protocol), so it is captured into
/// `app-output.log` (first 1 MB, while the recording runs). Its input is at end-of-file. The app belongs to the user: it is not killed when a recording ends.
/// </summary>
public sealed class LaunchedTarget
{
    private const int MaxLogChars = 1024 * 1024;
    private readonly Queue<string> _tail = new();
    private StreamWriter? _log;
    private int _written;
    private int _openStreams = 2;

    public Process Process { get; }
    public string Tail { get { lock (_tail) return string.Join('\n', _tail); } }

    private LaunchedTarget(Process process, string logPath)
    {
        Process = process;
        try { _log = new StreamWriter(new FileStream(logPath, FileMode.Create, FileAccess.Write, FileShare.Read)) { AutoFlush = true }; }
        catch (IOException) { _log = null; }
    }

    /// <summary>A named pipe on Windows, a short socket path elsewhere (Unix socket paths are limited to ~100 bytes).</summary>
    public static string NewPort()
    {
        var name = $"kkprof-{Environment.ProcessId}-{Guid.NewGuid().ToString("n")[..16]}"; // unguessable, one per recording
        if (OperatingSystem.IsWindows()) return name;
        var temp = Path.GetTempPath();
        return Path.Combine(temp.Length > 60 ? "/tmp" : temp, name);
    }

    public static string DotnetPath()
    {
        var own = Environment.ProcessPath;
        if (own is not null && Path.GetFileNameWithoutExtension(own).Equals("dotnet", StringComparison.OrdinalIgnoreCase)) return own;
        var exe = OperatingSystem.IsWindows() ? "dotnet.exe" : "dotnet";
        return Environment.GetEnvironmentVariable("DOTNET_ROOT") is { Length: > 0 } root && File.Exists(Path.Combine(root, exe))
            ? Path.Combine(root, exe)
            : exe;
    }

    /// <summary>
    /// What the IDE (SPAWN_ENV, DOTNET_DEFAULTS in process.rs) and the profiler add for their own processes. The app
    /// must behave as when started without them, or e.g. a net8 app would run on the newest installed runtime.
    /// </summary>
    private static readonly string[] Injected =
    [
        "DOTNET_DiagnosticPorts", "DOTNET_EnableEventPipe", "DOTNET_GCConserveMemory", "DOTNET_ROLL_FORWARD",
        "DOTNET_DISABLE_GUI_ERRORS", "DOTNET_NOLOGO", "DOTNET_CLI_TELEMETRY_OPTOUT", "DOTNET_SKIP_FIRST_TIME_EXPERIENCE",
        "MSBUILDDISABLENODEREUSE", "DOTNET_CLI_UI_LANGUAGE",
    ];

    /// <summary>Inherited environment minus ours, then the user's variables, then what this recording needs.</summary>
    public static void ApplyEnvironment(IDictionary<string, string?> environment, IReadOnlyDictionary<string, string>? user,
        IReadOnlyDictionary<string, string> extra)
    {
        foreach (var k in Injected) environment.Remove(k);
        foreach (var (k, v) in user ?? new Dictionary<string, string>()) environment[k] = v;
        // These two would take the diagnostics connection away from the recording.
        environment.Remove("DOTNET_DiagnosticPorts");
        environment.Remove("DOTNET_EnableEventPipe");
        foreach (var (k, v) in extra) environment[k] = v;
    }

    /// <summary>Runs the built dll or apphost directly (never `dotnet run`), so the process we profile is the app.</summary>
    public static LaunchedTarget Start(SessionStartParams p, IReadOnlyDictionary<string, string> extraEnvironment, string logPath)
    {
        var exe = p.ExePath!;
        var isDll = exe.EndsWith(".dll", StringComparison.OrdinalIgnoreCase);
        var info = new ProcessStartInfo(isDll ? DotnetPath() : exe)
        {
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8,
            WorkingDirectory = string.IsNullOrEmpty(p.Cwd) ? Path.GetDirectoryName(Path.GetFullPath(exe))! : p.Cwd,
        };
        if (isDll) info.ArgumentList.Add(Path.GetFullPath(exe));
        foreach (var a in p.Args ?? []) info.ArgumentList.Add(a);
        ApplyEnvironment(info.Environment, p.Env, extraEnvironment);

        var process = new Process { StartInfo = info };
        try { process.Start(); }
        catch (Win32Exception e) { throw new ProtocolException(e.NativeErrorCode == 5 ? "E_ACCESS_DENIED" : "E_TARGET_NOT_FOUND", $"Could not start the app: {e.Message}"); }
        var target = new LaunchedTarget(process, logPath);
        process.OutputDataReceived += (_, e) => target.Add(e.Data);
        process.ErrorDataReceived += (_, e) => target.Add(e.Data);
        // Nobody can type into it: end the input, so that ReadLine returns null instead of waiting forever.
        try { process.StandardInput.Close(); }
        catch (IOException) { /* the app is already gone */ }
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        return target;
    }

    private void Add(string? line)
    {
        lock (_tail)
        {
            if (line is null)
            {
                if (--_openStreams == 0) CloseLog();
                return;
            }
            if (line.Length > 500) line = line[..500];
            _tail.Enqueue(line);
            if (_tail.Count > 5) _tail.Dequeue();
            if (_log is null || _written > MaxLogChars) return;
            _written += line.Length + 1;
            _log.WriteLine(line);
        }
    }

    /// <summary>
    /// Ends the log when the recording ends: the app may live much longer, and an open file would keep the session from
    /// being deleted (Windows). Its pipes are still drained, so it never blocks on output.
    /// </summary>
    public void CloseLog()
    {
        lock (_tail)
        {
            _log?.Dispose();
            _log = null;
        }
    }

    public void Kill()
    {
        try
        {
            if (Process.HasExited) return;
            Process.Kill(entireProcessTree: true);
            Process.WaitForExit(3000);
        }
        catch (Exception e) when (e is InvalidOperationException or Win32Exception) { /* already gone */ }
    }
}

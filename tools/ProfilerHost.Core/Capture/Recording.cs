using System.Diagnostics;
using System.Text.Json.Serialization;
using Microsoft.Diagnostics.NETCore.Client;
using Microsoft.Diagnostics.Tracing;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;

namespace ProfilerHost.Core.Capture;

public sealed record SessionStateData(string SessionId, string State, long ElapsedMs, long FileBytes, long? LostEvents, ErrorInfo? Reason);
public sealed record SessionProgressData(string SessionId, long ElapsedMs, long FileBytes, long? LostEvents);

/// <summary>`session.start`, attach and launch in one shape.</summary>
public sealed record SessionStartParams
{
    public string Mode { get; init; } = "attach";
    public int? Pid { get; init; }
    public string? ExePath { get; init; }
    public string[]? Args { get; init; }
    public string? Cwd { get; init; }
    public Dictionary<string, string>? Env { get; init; }
    public bool SuspendOnStartup { get; init; } = true;
    /// <summary>Launch only: "port" (default) or "env" (DOTNET_EnableEventPipe fallback).</summary>
    public string? Method { get; init; }
    /// <summary>Attach only: the caller has just started the app, so its runtime may not be listening yet.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingDefault)]
    public bool WaitForRuntime { get; init; }
    public RecordingSettings? Settings { get; init; }
    public string SessionsDir { get; init; } = "";
    public string WorkspaceKey { get; init; } = "";
}

/// <summary>
/// One recording: owns the EventPipe session, the trace file and the session folder, from "starting" to "saved"/"failed".
/// The trace is copied as raw bytes; it is only read once, after the end, to count lost events.
/// </summary>
public sealed class Recording
{
    private static readonly TimeSpan RuntimeStartTimeout = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan StopTimeout = TimeSpan.FromSeconds(30);
    /// <summary>How long a launched app has to connect. Test seam.</summary>
    public static TimeSpan ConnectTimeout { get; set; } = TimeSpan.FromSeconds(30);
    private readonly Func<string, object, Task> _emit;
    private readonly HostLog _log;
    private readonly TaskCompletionSource _stop = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource<SessionInfo> _done = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource _sizeCap = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly Stopwatch _clock = new();
    private long _bytes;
    private Action<SessionInfo>? _completed;
    private HeavyWorkGate.Slot? _slot;

    private readonly string _dir;
    private SessionInfo _session;
    private FileStream? _lock;
    private Process? _process;
    private LaunchedTarget? _launched;
    private DiagnosticsClientConnector? _connector;
    private EventPipeSession? _pipe;
    private long _fileCapBytes;
    private readonly CancellationTokenSource _copyCancel = new();
    private Task? _ended;   // the trace has ended (or, without a pipe, the app)
    private bool _running;  // RunAsync owns the recording; before that a failed start kills the launched app

    public string SessionId => _session.SessionId;
    public int Pid => _session.Target.Pid;
    /// <summary>Completes when the session is saved or failed; never faults.</summary>
    public Task<SessionInfo> Completion => _done.Task;

    private Recording(string dir, SessionInfo session, Func<string, object, Task> emit, HostLog log)
    {
        (_dir, _session, _emit, _log) = (dir, session, emit, log);
    }

    private string TracePath => Path.Combine(_dir, SessionStore.TraceFile);

    /// <param name="completed">Runs once, before the final state is announced: whoever hears "saved" may start again.</param>
    public static async Task<Recording> StartAsync(SessionStartParams p, Func<string, object, Task> emit, HostLog log, Action<SessionInfo> completed, CancellationToken ct,
        HeavyWorkGate.Slot? slot = null)
    {
        ct.ThrowIfCancellationRequested();
        var settings = (p.Settings ?? RecordingSettings.Default).Normalize();
        var profileId = settings.Profile ?? CaptureProfiles.FromGoals(settings.Goals);
        _ = CaptureProfiles.Get(profileId, new CaptureOptions()); // fail on a bad id before anything starts
        if (p.Mode is not ("attach" or "launch")) throw new ProtocolException("E_BAD_REQUEST", "`mode` must be attach or launch.");
        var root = SessionStore.WorkspaceDir(p.SessionsDir, p.WorkspaceKey);

        // Janitor: only here (start of a recording, under the heavy-work gate), never during an analysis.
        SessionStore.RemoveTempFiles(p.SessionsDir, TimeSpan.FromMinutes(15));
        Heap.SnapshotStore.RemoveLeftovers(p.SessionsDir, p.WorkspaceKey, TimeSpan.FromMinutes(15));
        var (warnings, fileCapBytes) = CheckResources(p.SessionsDir, settings);
        const long Mb = 1024 * 1024;
        SessionStore.EnforceQuota(p.SessionsDir, settings.QuotaMB * Mb - Math.Min(fileCapBytes, Math.Min(256, settings.QuotaMB / 2) * Mb));

        var id = SessionStore.NewSessionId();
        var dir = Path.Combine(root, id);
        Directory.CreateDirectory(dir);
        var recording = new Recording(dir, new SessionInfo
        {
            SessionId = id, CreatedUtc = DateTime.UtcNow.ToString("O"), Mode = p.Mode, Profile = profileId,
            Settings = settings, Warnings = warnings, Goals = settings.Goals ?? [],
        }, emit, log);
        recording._completed = completed;
        recording._slot = slot;
        recording._fileCapBytes = fileCapBytes;
        recording._lock = SessionStore.Lock(dir);
        try
        {
            await recording.EmitStateAsync("starting", null).ConfigureAwait(false);
            if (p.Mode == "attach") await recording.AttachAsync(p, ct).ConfigureAwait(false);
            else if (p.Method == "env") recording.LaunchWithEnvironment(p);
            else await recording.LaunchSuspendedAsync(p, ct).ConfigureAwait(false);
            ct.ThrowIfCancellationRequested();
            SessionStore.Write(dir, recording._session);
        }
        catch (Exception e)
        {
            var error = ToError(e, recording._process);
            await recording.AbortAsync(error).ConfigureAwait(false);
            if (e is OperationCanceledException && ct.IsCancellationRequested) throw;
            throw new ProtocolException(error.Code, error.Message);
        }
        slot?.AllowSnapshotOf(recording.Pid); // before anyone hears "recording"
        await recording.EmitStateAsync("recording", null).ConfigureAwait(false);
        _ = Task.Run(() => recording.RunAsync(fileCapBytes), CancellationToken.None);
        return recording;
    }

    private static (ErrorInfo[] Warnings, long FileCapBytes) CheckResources(string sessionsDir, RecordingSettings settings)
    {
        const long Mb = 1024 * 1024;
        var warnings = new List<ErrorInfo>();
        var ram = EnvCheck.ReadRam();
        if (ram.AvailableBytes < 300 * Mb) throw new ProtocolException("E_LOW_MEMORY", $"Only about {ram.AvailableBytes / Mb} MB of memory is free.");
        if (ram.AvailableBytes < EnvCheck.LowMemoryBytes)
            warnings.Add(ErrorCatalog.Create("E_LOW_MEMORY", $"Only about {ram.AvailableBytes / Mb} MB of memory is free."));
        var cap = settings.MaxFileMB * Mb;
        if (EnvCheck.ReadDisk(sessionsDir) is { } disk)
        {
            if (disk.FreeBytes < 300 * Mb) throw new ProtocolException("E_LOW_DISK", $"Only {disk.FreeBytes / Mb} MB of disk space is free.");
            if (disk.FreeBytes < EnvCheck.LowDiskBytes) warnings.Add(ErrorCatalog.Create("E_LOW_DISK", $"Only {disk.FreeBytes / Mb} MB of disk space is free."));
            cap = Math.Min(cap, disk.FreeBytes / 2);
        }
        return (warnings.ToArray(), cap);
    }

    private CaptureProfile ProfileFor(int runtimeMajor)
    {
        var s = _session.Settings;
        var profile = CaptureProfiles.Get(_session.Profile, new CaptureOptions(runtimeMajor, s.CounterIntervalSeconds, s.NetworkEvents, s.GcSurvival));
        _session = _session with { Providers = profile.Providers.Select(x => x.ToConfigString()).ToArray() };
        return profile;
    }

    private async Task StartPipeAsync(DiagnosticsClient client, CaptureProfile profile, CancellationToken ct)
    {
        var configuration = new EventPipeSessionConfiguration(
            profile.Providers.Select(x => x.ToEventPipe()), _session.Settings.BufferMB, profile.Rundown, requestStackwalk: true);
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(TimeSpan.FromSeconds(30));
        _pipe = await client.StartEventPipeSessionAsync(configuration, timeout.Token).ConfigureAwait(false);
    }

    /// <summary>
    /// Starts the clock and drains the events. Called as soon as events can flow (before a suspended app is resumed):
    /// until somebody reads, the runtime only has its buffer.
    /// </summary>
    private void BeginRecording()
    {
        _clock.Start();
        _session = _session with { RecordingStartedUtc = DateTime.UtcNow.ToString("O") };
        _ended = _pipe is null ? _process!.WaitForExitAsync(_copyCancel.Token) : CopyAsync(_pipe.EventStream, _fileCapBytes, _copyCancel.Token);
    }

    private async Task AttachAsync(SessionStartParams p, CancellationToken ct)
    {
        if (p.Pid is not > 0) throw new ProtocolException("E_BAD_REQUEST", "`pid` is required.");
        var (target, process) = await FindTargetAsync(p.Pid.Value, p.WaitForRuntime, ct).ConfigureAwait(false);
        _process = process;
        _session = _session with { Target = target, Title = target.Name };
        await StartPipeAsync(new DiagnosticsClient(target.Pid), ProfileFor(TargetInspector.Major(target.RuntimeVersion) ?? 10), ct).ConfigureAwait(false);
        BeginRecording();
    }

    private static async Task<(TargetInfo, Process)> FindTargetAsync(int pid, bool waitForRuntime, CancellationToken ct)
    {
        var waited = Stopwatch.StartNew();
        while (true)
        {
            try { return await TargetInspector.AttachAsync(pid, ct).ConfigureAwait(false); }
            // No port yet, or a port that does not answer yet. Only worth another try while the app lives.
            catch (ProtocolException e) when (waitForRuntime && e.Code is "E_NOT_DOTNET" or "E_TARGET_NOT_FOUND"
                && waited.Elapsed < RuntimeStartTimeout && IsAlive(pid))
            {
                await Task.Delay(100, ct).ConfigureAwait(false);
            }
        }
    }

    private static bool IsAlive(int pid)
    {
        try
        {
            using var process = Process.GetProcessById(pid);
            return !process.HasExited;
        }
        catch (Exception e) when (e is ArgumentException or InvalidOperationException or System.ComponentModel.Win32Exception) { return false; }
    }

    private int PrepareLaunch(SessionStartParams p)
    {
        if (string.IsNullOrWhiteSpace(p.ExePath) || !File.Exists(p.ExePath))
            throw new ProtocolException("E_TARGET_NOT_FOUND", $"The program '{p.ExePath}' does not exist. Build the project first.");
        var facts = TargetInspector.Inspect(p.ExePath);
        var major = TargetInspector.RequestedMajor(p.ExePath);
        TargetInspector.EnsureSupported(major, facts.Arch, Path.GetFileName(p.ExePath));
        var name = Path.GetFileNameWithoutExtension(p.ExePath);
        _session = _session with
        {
            Title = name,
            Target = new TargetInfo(0, name, string.Join(' ', new[] { p.ExePath }.Concat(p.Args ?? [])), p.ExePath.Replace('\\', '/'),
                facts.Arch ?? TargetInspector.HostArch, facts.Tfm, null, facts.Configuration),
        };
        return major ?? 10;
    }

    private async Task LaunchSuspendedAsync(SessionStartParams p, CancellationToken ct)
    {
        var major = PrepareLaunch(p);
        var port = LaunchedTarget.NewPort();
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timeout.CancelAfter(ConnectTimeout);
        // Listen first, then start the app: the runtime connects to us and (with `suspend`) waits for ResumeRuntime.
        var connecting = DiagnosticsClientConnector.FromDiagnosticPort(port + ",listen", timeout.Token);
        var environment = new Dictionary<string, string>
        {
            ["DOTNET_DiagnosticPorts"] = port + (p.SuspendOnStartup ? ",connect,suspend" : ",connect,nosuspend"),
        };
        _launched = LaunchedTarget.Start(p, environment, Path.Combine(_dir, "app-output.log"));
        _process = _launched.Process;
        var exited = _process.WaitForExitAsync(timeout.Token);
        // A cancelled `exited` also completes: only a real exit counts, a timeout is reported below.
        if (await Task.WhenAny(connecting, exited).ConfigureAwait(false) == exited && exited.IsCompletedSuccessfully && !connecting.IsCompleted)
        {
            timeout.Cancel();
            await exited.ConfigureAwait(false);
            throw new ProtocolException("E_TARGET_EXITED", $"The app closed before the profiler could connect (exit code {_process.ExitCode}). {_launched.Tail}");
        }
        try { _connector = await connecting.ConfigureAwait(false); }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            throw new ProtocolException("E_NOT_DOTNET", $"The app did not connect to the profiler within {ConnectTimeout.TotalSeconds:0} s. Is it a .NET app with diagnostics enabled?");
        }
        // The library returns null instead of throwing when the wait is cancelled.
        ct.ThrowIfCancellationRequested();
        if (_connector is null) throw new ProtocolException("E_NOT_DOTNET", $"The app did not connect to the profiler within {ConnectTimeout.TotalSeconds:0} s. Is it a .NET app with diagnostics enabled?");
        await StartPipeAsync(_connector.Instance, ProfileFor(major), ct).ConfigureAwait(false);
        _session = _session with { Target = _session.Target with { Pid = _process.Id } };
        BeginRecording();
        if (p.SuspendOnStartup) _connector.Instance.ResumeRuntime();
        try
        {
            var info = await DiagnosticsIpc.GetProcessInfoAsync(_process.Id, ct).ConfigureAwait(false);
            if (info is not null) _session = _session with { Target = _session.Target with { RuntimeVersion = info.ClrVersion.Split('+')[0] } };
        }
        catch (ProtocolException) { /* a very short-lived app: the runtime version stays unknown */ }
    }

    /// <summary>
    /// Fallback without any diagnostics connection: the runtime writes the trace itself. It cannot be stopped from
    /// outside, so the file is complete (with method names) only after the app has exited.
    /// </summary>
    private void LaunchWithEnvironment(SessionStartParams p)
    {
        var profile = ProfileFor(PrepareLaunch(p));
        var environment = new Dictionary<string, string>
        {
            ["DOTNET_EnableEventPipe"] = "1",
            ["DOTNET_EventPipeOutputPath"] = TracePath,
            ["DOTNET_EventPipeConfig"] = string.Join(',', profile.Providers.Select(x => x.ToConfigString())),
            ["DOTNET_EventPipeCircularMB"] = _session.Settings.BufferMB.ToString("x"), // the runtime reads it as hex
            ["DOTNET_EventPipeOutputStreaming"] = "1",
        };
        _launched = LaunchedTarget.Start(p, environment, Path.Combine(_dir, "app-output.log"));
        _process = _launched.Process;
        _session = _session with { Target = _session.Target with { Pid = _process.Id } };
        BeginRecording();
    }

    public void RequestStop() => _stop.TrySetResult();

    private async Task RunAsync(long fileCapBytes)
    {
        _running = true;
        string? limit = null;
        ErrorInfo? reason = null;
        var aborted = false;
        try
        {
            var copyCancel = _copyCancel;
            var ended = _ended!;
            var s = _session.Settings;
            var requested = s.DurationSeconds == 0 ? s.MaxDurationSeconds : Math.Min(s.DurationSeconds, s.MaxDurationSeconds);
            var left = TimeSpan.FromSeconds(requested) - _clock.Elapsed;
            var duration = Task.Delay(left > TimeSpan.Zero ? left : TimeSpan.Zero, copyCancel.Token);
            Task first;
            while (true)
            {
                var tick = Task.Delay(1000, copyCancel.Token);
                first = await Task.WhenAny(ended, _stop.Task, duration, _sizeCap.Task, tick).ConfigureAwait(false);
                if (first != tick) break;
                if (_pipe is null)
                {
                    var trace = new FileInfo(TracePath);
                    _bytes = trace.Exists ? trace.Length : 0;
                    if (_bytes >= fileCapBytes) _sizeCap.TrySetResult();
                }
                await _emit("session.progress", new SessionProgressData(SessionId, _clock.ElapsedMilliseconds, Interlocked.Read(ref _bytes), null)).ConfigureAwait(false);
            }

            if (first == _sizeCap.Task) (limit, reason) = ("fileSize", ErrorCatalog.Create("E_LIMIT_REACHED", $"The trace reached the size limit of {fileCapBytes / (1024 * 1024)} MB."));
            // Reaching the requested time is the normal end; only the safety maximum is a "limit".
            else if (first == duration && (s.DurationSeconds == 0 || s.DurationSeconds > s.MaxDurationSeconds))
                (limit, reason) = ("duration", ErrorCatalog.Create("E_LIMIT_REACHED", $"The recording reached the maximum of {s.MaxDurationSeconds} s."));
            var recordedMs = _clock.ElapsedMilliseconds;
            await EmitStateAsync("stopping", reason).ConfigureAwait(false);

            if (_pipe is not null)
            {
                if (first != ended && !HasExited()) aborted |= !await StopPipeAsync().ConfigureAwait(false);
                // Stop makes the runtime append the rundown; drain it.
                if (await Task.WhenAny(ended, Task.Delay(StopTimeout)).ConfigureAwait(false) != ended)
                {
                    aborted = true;
                    copyCancel.Cancel();
                    _pipe.Dispose();
                }
                try { await ended.ConfigureAwait(false); }
                catch (Exception e) when (e is IOException or OperationCanceledException or ObjectDisposedException)
                {
                    aborted = true;
                    _log.Warn("The event stream ended early: " + e.Message);
                    if (e is IOException io && IsDiskFull(io))
                        reason = ErrorCatalog.Create("E_LOW_DISK", "The disk became full during the recording. Only the first part was saved.");
                }
            }

            if (first == ended && (_pipe is null || await ExitedSoonAsync().ConfigureAwait(false)))
                (limit, reason) = ("targetExited", ErrorCatalog.Create("E_TARGET_EXITED", "The app closed during the recording."));
            copyCancel.Cancel();
            _clock.Stop();
            var envStillRunning = _pipe is null && !HasExited();
            await FinishAsync(recordedMs, limit, reason, partial: aborted || envStillRunning, truncated: limit == "fileSize" || aborted).ConfigureAwait(false);
        }
        catch (Exception e)
        {
            _log.Error($"recording {SessionId} failed: {e}");
            await AbortAsync(ToError(e, _process)).ConfigureAwait(false);
        }
    }

    /// <summary>Test seam (disk-full).</summary>
    public static Func<string, Stream> OpenTrace { get; set; } =
        path => new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.Read, 1 << 16, useAsync: true);

    /// <summary>ERROR_DISK_FULL / ERROR_HANDLE_DISK_FULL on Windows, ENOSPC (28) elsewhere.</summary>
    public static bool IsDiskFull(IOException e) =>
        (e.HResult & 0xFFFF) is 112 or 39 || (!OperatingSystem.IsWindows() && e.HResult == 28);

    private async Task CopyAsync(Stream source, long capBytes, CancellationToken ct)
    {
        await using var file = OpenTrace(TracePath);
        // Leave the caller (session.start): reads of a busy app complete synchronously and would keep it here.
        await Task.Yield();
        var buffer = new byte[1 << 16];
        // Ask for the stop early enough to leave room for the rundown; give up only far beyond the cap.
        var soft = capBytes - capBytes / 10;
        var hard = capBytes + Math.Max(capBytes / 2, 32L * 1024 * 1024);
        while (true)
        {
            var n = await source.ReadAsync(buffer, ct).ConfigureAwait(false);
            if (n == 0) return;
            await file.WriteAsync(buffer.AsMemory(0, n), ct).ConfigureAwait(false);
            var total = Interlocked.Add(ref _bytes, n);
            if (total >= soft) _sizeCap.TrySetResult();
            if (total >= hard) throw new IOException("The trace grew far beyond the size limit; the rest was dropped.");
        }
    }

    private async Task<bool> StopPipeAsync()
    {
        using var timeout = new CancellationTokenSource(StopTimeout);
        try
        {
            await _pipe!.StopAsync(timeout.Token).ConfigureAwait(false);
            return true;
        }
        catch (Exception e)
        {
            // Normal when the app exits at the same moment; otherwise the trace is partial.
            _log.Warn("Could not stop the event session: " + e.Message);
            return await ExitedSoonAsync().ConfigureAwait(false);
        }
    }

    private bool HasExited()
    {
        try { return _process is null || _process.HasExited; }
        catch (Exception e) when (e is InvalidOperationException or System.ComponentModel.Win32Exception) { return false; }
    }

    private async Task<bool> ExitedSoonAsync()
    {
        for (var i = 0; i < 20 && !HasExited(); i++) await Task.Delay(100).ConfigureAwait(false);
        return HasExited();
    }

    /// <summary>Events the runtime dropped (buffer full), from the sequence numbers in the trace. Null = could not tell.</summary>
    public static long? CountLostEvents(string tracePath)
    {
        try
        {
            using var source = new EventPipeEventSource(tracePath);
            source.Process();
            return source.EventsLost;
        }
        catch (Exception) { return null; } // a cut-off file: unknown, not zero
    }

    private async Task FinishAsync(long durationMs, string? limit, ErrorInfo? reason, bool partial, bool truncated)
    {
        var trace = new FileInfo(TracePath);
        var bytes = trace.Exists ? trace.Length : 0;
        var lost = bytes > 0 ? CountLostEvents(TracePath) : null;
        var state = bytes > 0 ? "saved" : "failed";
        if (bytes == 0) reason ??= ErrorCatalog.Create("E_PARTIAL", "No data was recorded.");
        _session = _session with
        {
            State = state, DurationMs = durationMs, FileBytes = bytes, LostEvents = lost, LimitHit = limit, Reason = reason,
            Partial = partial || lost is null, Truncated = truncated, HostPeakWorkingSetBytes = PeakWorkingSet(),
        };
        await CompleteAsync().ConfigureAwait(false);
    }

    private async Task AbortAsync(ErrorInfo error)
    {
        _copyCancel.Cancel();
        _pipe?.Dispose();
        // An app we started and whose recording never began must not stay behind, maybe suspended.
        if (_launched is not null && !_running) _launched.Kill();
        // The trace file must be closed before its size is read.
        if (_ended is not null)
        {
            try { await _ended.WaitAsync(StopTimeout).ConfigureAwait(false); }
            catch (Exception e) { _log.Warn("cleanup: " + e.Message); } // whatever it is: the session must still complete
        }
        var trace = new FileInfo(TracePath);
        _session = _session with { State = "failed", Reason = error, Partial = true, FileBytes = trace.Exists ? trace.Length : 0 };
        await CompleteAsync().ConfigureAwait(false);
    }

    private async Task CompleteAsync()
    {
        try
        {
            _pipe?.Dispose();
            if (_connector is not null) await _connector.DisposeAsync().ConfigureAwait(false);
        }
        catch (Exception e) { _log.Warn("cleanup: " + e.Message); }
        _launched?.CloseLog();
        SaveSession();
        // A snapshot of the app may still be running: keep the session and the gate until it is done, so that no
        // analysis starts next to it and "saved" lists its id. The recording itself is already on disk.
        if (_slot?.CloseToSnapshotsAsync() is { IsCompleted: false } snapshot)
        {
            await snapshot.ConfigureAwait(false);
            SaveSession();
        }
        _lock?.Dispose();
        _lock = null;
        _completed?.Invoke(_session);
        try { await EmitStateAsync(_session.State, _session.Reason).ConfigureAwait(false); }
        catch (IOException e) { _log.Warn(e.Message); }
        _done.TrySetResult(_session);
    }

    /// <summary>`SnapshotIds` belong to the snapshot service: what is on disk wins over our copy.</summary>
    private void SaveSession()
    {
        try
        {
            _session = SessionStore.Update(_dir, disk => _session with { SnapshotIds = disk.SnapshotIds })
                ?? Written(_session); // nothing readable on disk yet (the start failed)
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { _log.Error("could not write session.json: " + e.Message); }

        SessionInfo Written(SessionInfo session)
        {
            SessionStore.Write(_dir, session);
            return session;
        }
    }

    private Task EmitStateAsync(string state, ErrorInfo? reason) => _emit("session.state",
        new SessionStateData(SessionId, state, _clock.ElapsedMilliseconds, state is "saved" or "failed" ? _session.FileBytes : Interlocked.Read(ref _bytes), _session.LostEvents, reason));

    public static long? PeakWorkingSet()
    {
        using var self = Process.GetCurrentProcess();
        if (self.PeakWorkingSet64 > 0) return self.PeakWorkingSet64;
        try
        {
            var line = File.ReadLines("/proc/self/status").FirstOrDefault(l => l.StartsWith("VmHWM:", StringComparison.Ordinal));
            return line is null ? null : long.Parse(line.Split(' ', StringSplitOptions.RemoveEmptyEntries)[1]) * 1024;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or FormatException) { return null; }
    }

    private static ErrorInfo ToError(Exception e, Process? process) => e switch
    {
        ProtocolException p => ErrorCatalog.Create(p.Code, p.Message),
        OperationCanceledException => ErrorCatalog.Create("E_CANCELLED", "Cancelled."),
        UnauthorizedAccessException => ErrorCatalog.Create("E_ACCESS_DENIED", e.Message),
        ServerNotAvailableException or EndOfStreamException => ErrorCatalog.Create(
            process is { HasExited: true } ? "E_TARGET_EXITED" : "E_TARGET_NOT_FOUND", e.Message),
        _ => ErrorCatalog.Create("E_INTERNAL", e.Message),
    };
}

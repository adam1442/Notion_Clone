using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Store;

/// <summary>PROTOCOL.md ▸ RecordingSettings. 0 or missing = default.</summary>
public sealed record RecordingSettings(
    int DurationSeconds, int MaxDurationSeconds, int BufferMB, int MaxFileMB, int QuotaMB, string[]? Goals,
    string? Profile = null, int CounterIntervalSeconds = 1, bool NetworkEvents = false, bool GcSurvival = false)
{
    public static readonly RecordingSettings Default = new(30, 300, 64, 1024, 2048, []);

    /// <summary>Applies defaults and hard limits. `DurationSeconds` 0 stays 0: record until stop or the maximum.</summary>
    public RecordingSettings Normalize() => this with
    {
        MaxDurationSeconds = MaxDurationSeconds <= 0 ? 300 : Math.Min(MaxDurationSeconds, 3600),
        DurationSeconds = Math.Clamp(DurationSeconds, 0, 3600),
        BufferMB = BufferMB <= 0 ? 64 : Math.Clamp(BufferMB, 4, 256),
        MaxFileMB = MaxFileMB <= 0 ? 1024 : Math.Min(MaxFileMB, 4096),
        QuotaMB = QuotaMB <= 0 ? 2048 : QuotaMB,
        Goals = Goals ?? [],
        CounterIntervalSeconds = Math.Clamp(CounterIntervalSeconds, 1, 60),
    };
}

public sealed record TargetInfo(int Pid, string Name, string? CommandLine, string? ExePath, string? Arch, string? Tfm, string? RuntimeVersion, string Configuration);

/// <summary>session.json (docs/profiler/DATA_MODEL.md). `null` = unknown, never 0.</summary>
public sealed record SessionInfo
{
    public string SessionId { get; init; } = "";
    public int Schema { get; init; } = 1;
    public string CreatedUtc { get; init; } = "";
    /// <summary>When the trace started; `atMs` of snapshots counts from here. Null in sessions of older versions.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? RecordingStartedUtc { get; init; }
    public string Title { get; init; } = "";
    /// <summary>recording | saved | analyzed | incomplete | failed</summary>
    public string State { get; init; } = "recording";
    public string Mode { get; init; } = "attach";
    public string Profile { get; init; } = "quick";
    public TargetInfo Target { get; init; } = new(0, "", null, null, null, null, null, "unknown");
    public RecordingSettings Settings { get; init; } = RecordingSettings.Default;
    public string[] Providers { get; init; } = [];
    public long DurationMs { get; init; }
    public long FileBytes { get; init; }
    public long? SampleCount { get; init; }
    public double? SampleIntervalMsMedian { get; init; }
    public long? LostEvents { get; init; }
    public bool Partial { get; init; }
    public bool Truncated { get; init; }
    /// <summary>duration | fileSize | targetExited</summary>
    public string? LimitHit { get; init; }
    public ErrorInfo? Reason { get; init; }
    public ErrorInfo[] Warnings { get; init; } = [];
    public long? HostPeakWorkingSetBytes { get; init; }
    public string HostVersion { get; init; } = ProtocolInfo.HostVersion;
    public int ProtocolVersion { get; init; } = ProtocolInfo.Version;
    public string[] Goals { get; init; } = [];
    public string[] SnapshotIds { get; init; } = [];
}

public sealed record SessionList(int Total, IReadOnlyList<SessionInfo> Sessions);

/// <summary>
/// `&lt;sessionsDir&gt;/&lt;workspaceKey&gt;/&lt;sessionId&gt;/{session.json, trace.nettrace}`. A recording holds `.lock` open, so
/// neither this host nor another one (CLI) deletes it.
/// </summary>
public static partial class SessionStore
{
    public const string SessionFile = "session.json";
    public const string TraceFile = "trace.nettrace";
    private const string LockFile = ".lock";

    [GeneratedRegex(@"^[A-Za-z0-9_\-][A-Za-z0-9._\-]{0,127}$")]
    private static partial Regex SafeName();

    private static string Checked(string value, string what) =>
        value is not null && SafeName().IsMatch(value) ? value : throw new ProtocolException("E_BAD_REQUEST", $"Invalid {what}.");

    public static string WorkspaceDir(string sessionsDir, string workspaceKey)
    {
        if (string.IsNullOrWhiteSpace(sessionsDir) || !Path.IsPathFullyQualified(sessionsDir))
            throw new ProtocolException("E_BAD_REQUEST", "`sessionsDir` must be an absolute path.");
        return Path.Combine(sessionsDir, Checked(workspaceKey, "workspaceKey"));
    }

    public static string SessionDir(string sessionsDir, string workspaceKey, string sessionId) =>
        Path.Combine(WorkspaceDir(sessionsDir, workspaceKey), Checked(sessionId, "sessionId"));

    public static string NewSessionId() =>
        $"{DateTime.UtcNow:yyyyMMdd-HHmmss}-{Guid.NewGuid().ToString("n")[..6]}";

    public static FileStream Lock(string dir) =>
        new(Path.Combine(dir, LockFile), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None, 1, FileOptions.DeleteOnClose);

    public static bool IsLocked(string dir)
    {
        var path = Path.Combine(dir, LockFile);
        if (!File.Exists(path)) return false;
        try
        {
            using var _ = new FileStream(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None);
            return false; // left over from a crash
        }
        catch (FileNotFoundException) { return false; }
        catch (IOException) { return true; }
        catch (UnauthorizedAccessException) { return true; }
    }

    // Recording, snapshot and analysis write session.json from different threads.
    private static readonly object WriteLock = new();

    /// <summary>Re-reads and rewrites in one step. Null (and nothing written) when there is no readable session.</summary>
    public static SessionInfo? Update(string dir, Func<SessionInfo, SessionInfo> change)
    {
        lock (WriteLock)
        {
            if (TryRead(dir) is not { } current) return null;
            var changed = change(current);
            Write(dir, changed);
            return changed;
        }
    }

    /// <summary>Atomic: a crash leaves either the old or the new file.</summary>
    public static void Write(string dir, SessionInfo session)
    {
        lock (WriteLock) Replace(dir, session);
    }

    private static void Replace(string dir, SessionInfo session)
    {
        var temp = Path.Combine(dir, SessionFile + ".tmp");
        using (var file = new FileStream(temp, FileMode.Create, FileAccess.Write))
        {
            JsonSerializer.Serialize(file, session, Json.Options);
            file.Flush(flushToDisk: true);
        }
        File.Move(temp, Path.Combine(dir, SessionFile), overwrite: true);
    }

    private static SessionInfo? TryRead(string dir)
    {
        try
        {
            using var file = File.OpenRead(Path.Combine(dir, SessionFile));
            var session = JsonSerializer.Deserialize<SessionInfo>(file, Json.Options);
            return session is { SessionId.Length: > 0 } ? session : null;
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return null; }
    }

    /// <summary>A "recording" session nobody holds is what a crashed host left behind.</summary>
    private static SessionInfo Recover(string dir, SessionInfo session)
    {
        if (session.State != "recording" || IsLocked(dir)) return session;
        var trace = new FileInfo(Path.Combine(dir, TraceFile));
        var recovered = session with { State = "incomplete", Partial = true, FileBytes = trace.Exists ? trace.Length : 0 };
        try { Write(dir, recovered); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* report it anyway */ }
        return recovered;
    }

    public static SessionInfo Open(string sessionsDir, string workspaceKey, string sessionId)
    {
        var dir = SessionDir(sessionsDir, workspaceKey, sessionId);
        if (!Directory.Exists(dir)) throw new ProtocolException("E_SESSION_NOT_FOUND", $"Session {sessionId} does not exist.");
        return Recover(dir, TryRead(dir) ?? throw new ProtocolException("E_SESSION_CORRUPT", $"Session {sessionId} has no readable {SessionFile}."));
    }

    /// <summary>Newest first. Unreadable folders are not listed.</summary>
    public static SessionList List(string sessionsDir, string workspaceKey, int offset, int limit)
    {
        var root = WorkspaceDir(sessionsDir, workspaceKey);
        if (!Directory.Exists(root)) return new(0, []);
        var all = Directory.EnumerateDirectories(root)
            .Select(d => TryRead(d) is { } s ? Recover(d, s) : null)
            .OfType<SessionInfo>()
            .OrderByDescending(s => s.CreatedUtc, StringComparer.Ordinal)
            .ToArray();
        return new(all.Length, all.Skip(Math.Max(0, offset)).Take(limit <= 0 ? 50 : Math.Min(limit, 200)).ToArray());
    }

    public static void Delete(string sessionsDir, string workspaceKey, string sessionId)
    {
        var dir = SessionDir(sessionsDir, workspaceKey, sessionId);
        if (!Directory.Exists(dir)) throw new ProtocolException("E_SESSION_NOT_FOUND", $"Session {sessionId} does not exist.");
        if (IsLocked(dir)) throw new ProtocolException("E_BUSY", "This session is still being recorded.");
        Directory.Delete(dir, recursive: true);
    }

    // The only files the janitor may delete: the CLI's `--out` can be any folder, with files of the user in it.
    private static readonly string[] CacheLeftovers =
        [CpuService.CacheFile + ".tmp", CpuService.CacheFile + ".etlx", CpuService.CacheFile + ".etlx.new", CpuService.EventCacheFile + ".tmp"];
    private static readonly string[] SessionLeftovers = [SessionFile + ".tmp", .. CacheLeftovers];

    /// <summary>
    /// Removes what a killed host left behind: half-written files and the large `.etlx` conversion. Only known names,
    /// and only in session and snapshot folders of this store. `minAge` protects a second IDE window that is writing
    /// right now. Only call while holding the heavy-work gate.
    /// </summary>
    public static int RemoveTempFiles(string sessionsDir, TimeSpan minAge)
    {
        if (!Directory.Exists(sessionsDir)) return 0;
        var removed = 0;
        var options = new EnumerationOptions { IgnoreInaccessible = true };
        IEnumerable<string> Folders(string dir) => Directory.Exists(dir) ? Directory.EnumerateDirectories(dir, "*", options).ToList() : [];

        void Clean(string dir, string[] names)
        {
            foreach (var file in names.Select(n => Path.Combine(dir, n)))
            {
                try
                {
                    if (!File.Exists(file) || DateTime.UtcNow - File.GetLastWriteTimeUtc(file) < minAge) continue;
                    File.Delete(file);
                    removed++;
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* in use: next time */ }
            }
        }

        void Snapshots(string parent)
        {
            foreach (var dir in Folders(parent))
                if (Heap.SnapshotStore.IsSnapshotFolder(dir)) Clean(dir, Heap.SnapshotStore.TempFiles);
        }

        foreach (var dir in Folders(sessionsDir).SelectMany(Folders))
        {
            if (Path.GetFileName(dir) == Heap.SnapshotStore.Folder) Snapshots(dir); // quick snapshots
            else if (File.Exists(Path.Combine(dir, SessionFile)) || File.Exists(Path.Combine(dir, SessionFile + ".tmp")))
            {
                Clean(dir, SessionLeftovers);
                Clean(Path.Combine(dir, CpuService.CacheDir), CacheLeftovers);
                Snapshots(Path.Combine(dir, Heap.SnapshotStore.Folder));
            }
        }
        return removed;
    }

    private static long Size(string dir)
    {
        try { return new DirectoryInfo(dir).EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { return 0; }
    }

    /// <summary>Deletes the oldest sessions of all workspaces until the total is at most `maxBytes`. Returns the deleted ids.</summary>
    public static IReadOnlyList<string> EnforceQuota(string sessionsDir, long maxBytes, IReadOnlySet<string>? keep = null)
    {
        var deleted = new List<string>();
        if (!Directory.Exists(sessionsDir)) return deleted;
        var sessions = Directory.EnumerateDirectories(sessionsDir)
            .SelectMany(Directory.EnumerateDirectories)
            // Only folders this store created are ever deleted.
            .Where(d => File.Exists(Path.Combine(d, SessionFile)))
            .Select(d => (Dir: d, Id: Path.GetFileName(d), Bytes: Size(d), Created: TryRead(d)?.CreatedUtc ?? ""))
            // Quick snapshots share the quota (snapshots of a session count as part of the session).
            .Concat(Directory.EnumerateDirectories(sessionsDir)
                .Select(w => Path.Combine(w, Heap.SnapshotStore.Folder)).Where(Directory.Exists).SelectMany(Directory.EnumerateDirectories)
                .Select(d => (Dir: d, Id: Path.GetFileName(d), Bytes: Size(d), Created: Heap.SnapshotStore.TryRead(d)?.TakenUtc ?? ""))
                .Where(s => s.Created.Length > 0))
            .OrderBy(s => s.Created, StringComparer.Ordinal)
            .ToList();
        var total = sessions.Sum(s => s.Bytes);
        foreach (var s in sessions)
        {
            if (total <= maxBytes) break;
            if (keep?.Contains(s.Id) == true || IsLocked(s.Dir)) continue;
            try
            {
                Directory.Delete(s.Dir, recursive: true);
                total -= s.Bytes;
                deleted.Add(s.Id);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* in use: try the next one */ }
        }
        return deleted;
    }
}

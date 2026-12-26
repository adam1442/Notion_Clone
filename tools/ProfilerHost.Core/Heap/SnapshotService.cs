using ProfilerHost.Core.Heap.Leaks;
using System.Diagnostics;
using System.Diagnostics.Tracing;
using System.Text.Json;
using Microsoft.Diagnostics.NETCore.Client;
using Microsoft.Diagnostics.Tracing;
using ProfilerHost.Core.Analysis.Events;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;

namespace ProfilerHost.Core.Heap;

/// <summary>Where snapshots live: `&lt;workspace&gt;/snapshots/&lt;id&gt;` (quick) or `&lt;session&gt;/snapshots/&lt;id&gt;`.</summary>
public static class SnapshotStore
{
    public const string Folder = "snapshots";
    public const string InfoFile = "snapshot.json";
    public const string HeapFile = "heap.kheap";

    public static string NewId() => "snap-" + DateTime.UtcNow.ToString("yyyyMMdd-HHmmssfff") + "-" + Guid.NewGuid().ToString("n")[..4];

    public static string Parent(string sessionsDir, string workspaceKey, string? sessionId) => Path.Combine(
        string.IsNullOrEmpty(sessionId) ? SessionStore.WorkspaceDir(sessionsDir, workspaceKey) : SessionStore.SessionDir(sessionsDir, workspaceKey, sessionId),
        Folder);

    private static IEnumerable<string> Parents(string sessionsDir, string workspaceKey, string? sessionId)
    {
        if (!string.IsNullOrEmpty(sessionId)) return [Parent(sessionsDir, workspaceKey, sessionId)];
        var root = SessionStore.WorkspaceDir(sessionsDir, workspaceKey);
        if (!Directory.Exists(root)) return [];
        return Directory.EnumerateDirectories(root).Select(d => Path.Combine(d, Folder)).Prepend(Path.Combine(root, Folder));
    }

    public static SnapshotInfo? TryRead(string dir)
    {
        try
        {
            using var file = File.OpenRead(Path.Combine(dir, InfoFile));
            return JsonSerializer.Deserialize<SnapshotInfo>(file, Json.Options) is { SnapshotId.Length: > 0 } info ? info : null;
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return null; }
    }

    public static void Write(string dir, SnapshotInfo info)
    {
        var path = Path.Combine(dir, InfoFile);
        File.WriteAllBytes(path + ".tmp", JsonSerializer.SerializeToUtf8Bytes(info, Json.Options));
        File.Move(path + ".tmp", path, overwrite: true);
    }

    /// <summary>Newest first; without a session id: quick snapshots and those of every session.</summary>
    public static IReadOnlyList<SnapshotInfo> List(string sessionsDir, string workspaceKey, string? sessionId) =>
        Parents(sessionsDir, workspaceKey, sessionId).Where(Directory.Exists).SelectMany(Directory.EnumerateDirectories)
            .Select(TryRead).OfType<SnapshotInfo>()
            .OrderByDescending(s => s.TakenUtc, StringComparer.Ordinal).Take(200).ToList();

    /// <summary>Half-written files a killed host can leave in a snapshot folder.</summary>
    public static readonly string[] TempFiles =
        [InfoFile + ".tmp", HeapFile + ".tmp", HeapFile + ".values.tmp", "heap.kdom.tmp", "capture.dmp.tmp"];

    public static bool IsSnapshotFolder(string dir) =>
        Path.GetFileName(dir).StartsWith("snap-", StringComparison.Ordinal) || File.Exists(Path.Combine(dir, InfoFile));

    /// <summary>
    /// Folders without snapshot.json are what a killed host left behind; they can hold a memory dump of the app.
    /// A folder with anything this store does not write is left alone.
    /// Only call while holding the heavy-work gate. `minAge` protects a second IDE window that is writing right now.
    /// </summary>
    public static void RemoveLeftovers(string sessionsDir, string workspaceKey, TimeSpan minAge)
    {
        foreach (var dir in Parents(sessionsDir, workspaceKey, null).Where(Directory.Exists).SelectMany(Directory.EnumerateDirectories).ToList())
        {
            if (File.Exists(Path.Combine(dir, InfoFile)) || !IsSnapshotFolder(dir)) continue;
            try
            {
                var entries = new DirectoryInfo(dir).GetFileSystemInfos();
                if (!entries.All(e => e is FileInfo && (TempFiles.Contains(e.Name) || e.Name is HeapFile or "heap.kdom"))) continue;
                var newest = entries.Select(f => f.LastWriteTimeUtc).Append(Directory.GetLastWriteTimeUtc(dir)).Max();
                if (DateTime.UtcNow - newest < minAge) continue;
                foreach (var e in entries) e.Delete();
                Directory.Delete(dir); // not recursive: whatever appeared meanwhile stays
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* in use: next time */ }
        }
    }

    public static (string Dir, SnapshotInfo Info) Find(string sessionsDir, string workspaceKey, string? sessionId, string snapshotId)
    {
        // The id becomes a folder name: the same rule as session ids.
        _ = SessionStore.SessionDir(sessionsDir, workspaceKey, snapshotId);
        foreach (var parent in Parents(sessionsDir, workspaceKey, sessionId))
        {
            var dir = Path.Combine(parent, snapshotId);
            if (!Directory.Exists(dir)) continue;
            var info = TryRead(dir) ?? throw new ProtocolException("E_SNAPSHOT_CORRUPT", $"Snapshot {snapshotId} has no readable {InfoFile}.");
            return (dir, info);
        }
        throw new ProtocolException("E_SNAPSHOT_NOT_FOUND", $"Snapshot {snapshotId} does not exist.");
    }
}

/// <summary>
/// Forces one full, blocking collection in the target: enabling the runtime provider with the `GCHeapCollect`
/// keyword is what PerfView and dotnet-gcdump rely on. No trace is stored.
/// </summary>
public static class GcCollector
{
    private const long GcKeyword = 0x1, HeapCollectKeyword = 0x800000;

    /// <returns>(seen the collection finish, its suspension in ms)</returns>
    public static async Task<(bool Collected, double? Ms)> CollectAsync(int pid, CancellationToken ct, int timeoutMs = 10_000)
    {
        var providers = new[] { new EventPipeProvider("Microsoft-Windows-DotNETRuntime", EventLevel.Informational, GcKeyword | HeapCollectKeyword) };
        using var session = await new DiagnosticsClient(pid).StartEventPipeSessionAsync(providers, requestRundown: false, circularBufferMB: 16, ct).ConfigureAwait(false);
        var done = new TaskCompletionSource<double?>(TaskCreationOptions.RunContinuationsAsynchronously);
        var reading = Task.Run(() =>
        {
            try
            {
                using var source = new EventPipeEventSource(session.EventStream);
                double? suspended = null;
                var induced = -1;
                source.Clr.GCSuspendEEStart += e => suspended = e.TimeStampRelativeMSec;
                source.Clr.GCStart += e =>
                {
                    if (e.Depth == 2) induced = e.Count;
                };
                source.Clr.GCStop += e =>
                {
                    if (e.Count == induced) done.TrySetResult(suspended is { } s ? Math.Round(e.TimeStampRelativeMSec - s, 2) : null);
                };
                source.Process();
            }
            catch (Exception e) { done.TrySetException(e); }
        }, CancellationToken.None);

        (bool, double?) result = (false, null);
        try
        {
            result = (true, await done.Task.WaitAsync(TimeSpan.FromMilliseconds(timeoutMs), ct).ConfigureAwait(false));
        }
        catch (Exception e) when (e is not OperationCanceledException) { /* not confirmed: reported as such */ }
        try
        {
            using var stopping = new CancellationTokenSource(5000);
            await session.StopAsync(stopping.Token).ConfigureAwait(false);
            await reading.WaitAsync(stopping.Token).ConfigureAwait(false);
        }
        catch (Exception e) when (e is IOException or OperationCanceledException or ServerNotAvailableException) { /* the target exited */ }
        return result;
    }
}

/// <summary>`snapshot.*` and `heap.*`.</summary>
public sealed class SnapshotService(HeavyWorkGate gate, Func<string, object, Task> emit, HostLog log) : IDisposable
{
    private const long Mb = 1024 * 1024;

    private readonly SemaphoreSlim _lock = new(1, 1);
    private readonly List<(string Path, HeapView View)> _views = [];

    /// <summary>Test seam: replaces the source selection.</summary>
    public Func<string?, IHeapSource>? SourceFactory { get; init; }

    public static IHeapSource Source(string? requested) => requested switch
    {
        "dump" => new DumpHeapSource(),
        "pss" when OperatingSystem.IsWindows() => new PssHeapSource(),
        null or "" or "auto" => OperatingSystem.IsWindows() ? new PssHeapSource() : new DumpHeapSource(),
        _ => throw new ProtocolException("E_BAD_REQUEST", $"Snapshot source '{requested}' is not available here."),
    };

    /// <summary>Rough needs, from the target's working set (an estimate, labelled as such in messages).</summary>
    public static (long RamBytes, long DiskBytes) Estimate(long targetWorkingSet, bool typesOnly, bool dump)
    {
        var objects = targetWorkingSet / 50;
        var ram = Math.Min(450 * Mb, 120 * Mb + objects * (typesOnly ? 25 : 45));
        var disk = (typesOnly ? targetWorkingSet / 4 : targetWorkingSet) + (dump ? targetWorkingSet + 200 * Mb : 0) + 100 * Mb;
        return (ram, disk);
    }

    public static IReadOnlyList<ErrorInfo> Preflight(long workingSet, long? freeRam, long? freeDisk, bool typesOnly, bool dump)
    {
        var (ram, disk) = Estimate(workingSet, typesOnly, dump);
        var warnings = new List<ErrorInfo>();
        if (freeRam is { } r && r < ram)
            warnings.Add(ErrorCatalog.Create("E_LOW_MEMORY",
                $"A snapshot of this app needs about {ram / Mb} MB of memory (estimate); {r / Mb} MB are free. You can continue anyway, or take a type-only snapshot (counts and sizes, no references)."));
        if (freeDisk is { } d && d < disk)
            warnings.Add(ErrorCatalog.Create("E_LOW_DISK", $"A snapshot of this app needs about {disk / Mb} MB of disk space (estimate); {d / Mb} MB are free."));
        return warnings;
    }

    private static long? FreeRam() => EnvCheck.ReadRam() is { AvailableBytes: > 0 } ram ? ram.AvailableBytes : null;

    public async Task<SnapshotResult> TakeAsync(SnapshotTakeParams p, long requestId, CancellationToken ct)
    {
        var typesOnly = p.Mode switch
        {
            null or "" or "full" => false,
            "types" => true,
            _ => throw new ProtocolException("E_BAD_REQUEST", "`mode` is \"full\" or \"types\"."),
        };
        var source = SourceFactory?.Invoke(p.Source) ?? Source(p.Source);
        var session = string.IsNullOrEmpty(p.SessionId) ? null : SessionStore.Open(p.SessionsDir, p.WorkspaceKey, p.SessionId);
        var parent = SnapshotStore.Parent(p.SessionsDir, p.WorkspaceKey, p.SessionId);

        // Without a session id it is a quick snapshot, which is still fine next to the recording of the same process.
        using var heavy = gate.EnterSnapshot(p.Pid);
        var (target, process) = await TargetInspector.AttachAsync(p.Pid, ct).ConfigureAwait(false);
        using var owned = process;
        SnapshotStore.RemoveLeftovers(p.SessionsDir, p.WorkspaceKey, TimeSpan.FromMinutes(15));

        if (!p.Force)
        {
            var warnings = Preflight(process.WorkingSet64, FreeRam(), EnvCheck.ReadDisk(p.SessionsDir)?.FreeBytes, typesOnly, source.Kind == "dump");
            if (warnings.Count > 0) throw new ProtocolException(warnings[0].Code, warnings[0].Message);
        }

        var id = SnapshotStore.NewId();
        var dir = Path.Combine(parent, id);
        Directory.CreateDirectory(dir);
        Task Progress(string phase, int percent, int objects) => emit("snapshot.progress", new SnapshotProgressData(requestId, phase, percent, objects));
        try
        {
            var (collected, collectMs) = (false, (double?)null);
            if (p.CollectFirst)
            {
                await Progress("collect", 0, 0).ConfigureAwait(false);
                (collected, collectMs) = await GcCollector.CollectAsync(p.Pid, ct).ConfigureAwait(false);
            }

            await Progress("capture", 0, 0).ConfigureAwait(false);
            var taken = DateTime.UtcNow;
            IHeapCapture capture;
            try { capture = await source.CaptureAsync(p.Pid, dir, ct).ConfigureAwait(false); }
            catch (Exception e) when (source.Kind == "pss" && p.Source is null or "" or "auto" && e is not (OperationCanceledException or OutOfMemoryException) && !process.HasExited)
            {
                log.Warn("PSS snapshot failed, using a dump instead: " + e.Message);
                source = new DumpHeapSource();
                capture = await source.CaptureAsync(p.Pid, dir, ct).ConfigureAwait(false);
            }

            BuildResult result;
            var file = Path.Combine(dir, SnapshotStore.HeapFile);
            bool reliableStacks;
            double pause;
            string runtime;
            using (capture)
            {
                reliableStacks = capture.ConsistentStacks;
                pause = Math.Round(capture.PauseMs, 2);
                runtime = capture.RuntimeVersion;
                var options = new BuildOptions
                {
                    TypesOnly = typesOnly,
                    MaxObjects = p.MaxObjects is > 0 and var o ? Math.Min(o, 20_000_000) : 5_000_000,
                    MaxFileBytes = (p.MaxFileMB is > 0 and var m ? Math.Min(m, 2048) : 600) * Mb,
                    // After a forced collection, missing a stack root would call live objects garbage.
                    DetectGarbage = !(p.CollectFirst && collected && !capture.ConsistentStacks),
                };
                result = await Task.Run(() => SnapshotBuilder.Build(capture, file, options,
                    (phase, percent, objects) => _ = Progress(phase, percent, objects), ct), ct).ConfigureAwait(false);
            }

            var info = new SnapshotInfo
            {
                SnapshotId = id, SessionId = session?.SessionId,
                Name = Clip(string.IsNullOrWhiteSpace(p.Name) ? "Snapshot " + taken.ToLocalTime().ToString("HH:mm:ss") : p.Name.Trim()),
                TakenUtc = taken.ToString("O"), AtMs = AtMs(session, taken), Pid = p.Pid, ProcessName = target.Name, RuntimeVersion = runtime,
                Arch = target.Arch, Configuration = target.Configuration, Source = source.Kind, Mode = typesOnly ? "types" : "full",
                CollectFirst = p.CollectFirst, Collected = collected, CollectMs = collectMs, PauseMs = pause,
                ObjectCount = result.Objects, EdgeCount = result.Edges, TypeCount = result.Types, RootCount = result.Roots,
                TotalBytes = result.TotalBytes, ReachableBytes = result.ReachableBytes, GarbageObjects = result.GarbageObjects,
                GarbageBytes = result.GarbageBytes, BytesByGeneration = result.BytesByGeneration, Partial = result.Partial,
                PartialReason = result.PartialReason, UnreadableObjects = result.Unreadable, ValuesTruncated = result.ValuesTruncated,
                StackRootsReliable = reliableStacks, FileBytes = result.FileBytes, HostVersion = ProtocolInfo.HostVersion,
                FormatVersion = (int)KHeapFormat.Version,
            };
            SnapshotStore.Write(dir, info);
            if (session is not null)
            {
                var sessionDir = SessionStore.SessionDir(p.SessionsDir, p.WorkspaceKey, session.SessionId);
                AddMarker(sessionDir, info);
                // Not `session`: it was read before the capture, and the recording may have ended since.
                SessionStore.Update(sessionDir, s => s with { SnapshotIds = [.. s.SnapshotIds, id] });
            }
            ApplyQuota(p, new HashSet<string> { id, session?.SessionId ?? id });
            await emit("snapshot.saved", new SnapshotResult(info)).ConfigureAwait(false);
            return new(info);
        }
        catch (Exception e)
        {
            Remove(dir);
            if (e is OperationCanceledException or ProtocolException) throw;
            log.Error("snapshot failed: " + e);
            if (Exited(process)) throw new ProtocolException("E_TARGET_EXITED", "The app closed while the snapshot was being taken.");
            throw e switch
            {
                UnauthorizedAccessException => new ProtocolException("E_ACCESS_DENIED", e.Message),
                OutOfMemoryException => new ProtocolException("E_LOW_MEMORY", "The snapshot did not fit into memory. Try a type-only snapshot."),
                _ => new ProtocolException("E_SNAPSHOT_FAILED", e.Message),
            };
        }
        finally
        {
            GC.Collect(GC.MaxGeneration, GCCollectionMode.Aggressive, blocking: true, compacting: true);
        }
    }

    /// <summary>Only with the user's quota: deleting old sessions against a guessed limit would lose data.</summary>
    public static void ApplyQuota(SnapshotTakeParams p, IReadOnlySet<string> keep)
    {
        if (p.QuotaMB is > 0 and var quota) SessionStore.EnforceQuota(p.SessionsDir, quota * Mb, keep);
    }

    private static string Clip(string name) => name.Length > 120 ? name[..120] : name;

    private static bool Exited(Process process)
    {
        try { return process.WaitForExit(500); }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException) { return false; }
    }

    /// <summary>Position on the recording's timeline. Older sessions only know when they were created.</summary>
    public static long? AtMs(SessionInfo? session, DateTime taken) =>
        session is not null && DateTime.TryParse(session.RecordingStartedUtc ?? session.CreatedUtc, null, System.Globalization.DateTimeStyles.RoundtripKind, out var start)
            ? (long)Math.Max(0, (taken - start).TotalMilliseconds) : null;

    private void AddMarker(string sessionDir, SnapshotInfo info)
    {
        var path = Path.Combine(sessionDir, "markers.json");
        try
        {
            var markers = File.Exists(path) ? JsonSerializer.Deserialize<List<MarkerRow>>(File.ReadAllBytes(path), Json.Options) ?? [] : [];
            markers.Add(new MarkerRow("snapshot", info.AtMs ?? 0, 0, 1, info.Name));
            File.WriteAllBytes(path, JsonSerializer.SerializeToUtf8Bytes(markers, Json.Options));
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { log.Warn("markers.json: " + e.Message); }
    }

    private void Remove(string dir)
    {
        try { Directory.Delete(dir, recursive: true); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { log.Warn("could not remove " + dir + ": " + e.Message); }
    }

    public static SnapshotListResult List(HeapParams p) => new(SnapshotStore.List(p.SessionsDir, p.WorkspaceKey, p.SessionId));

    public async Task<EmptyResult> DeleteAsync(HeapParams p, CancellationToken ct)
    {
        await _lock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            var (dir, info) = SnapshotStore.Find(p.SessionsDir, p.WorkspaceKey, p.SessionId, p.SnapshotId);
            Forget(Path.Combine(dir, SnapshotStore.HeapFile));
            Directory.Delete(dir, recursive: true);
            if (info.SessionId is { } owner)
            {
                _ = SessionStore.Open(p.SessionsDir, p.WorkspaceKey, owner); // fails for a missing session
                SessionStore.Update(SessionStore.SessionDir(p.SessionsDir, p.WorkspaceKey, owner),
                    s => s with { SnapshotIds = [.. s.SnapshotIds.Where(x => x != info.SnapshotId)] });
            }
            return new();
        }
        finally { _lock.Release(); }
    }

    public static SnapshotResult Rename(HeapParams p)
    {
        if (string.IsNullOrWhiteSpace(p.Name)) throw new ProtocolException("E_BAD_REQUEST", "`name` is empty.");
        var (dir, info) = SnapshotStore.Find(p.SessionsDir, p.WorkspaceKey, p.SessionId, p.SnapshotId);
        info = info with { Name = Clip(p.Name.Trim()) };
        SnapshotStore.Write(dir, info);
        return new(info);
    }

    /// <summary>Runs one `heap.*` query. The two last used snapshots stay loaded.</summary>
    public async Task<object> QueryAsync(string type, HeapParams p, CancellationToken ct, long requestId = 0)
    {
        await _lock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            HeapView Load(string? id)
            {
                var (dir, _) = SnapshotStore.Find(p.SessionsDir, p.WorkspaceKey, p.SessionId, id ?? "");
                ct.ThrowIfCancellationRequested();
                var view = View(Path.Combine(dir, SnapshotStore.HeapFile));
                view.Cancel = ct;
                view.Progress = (phase, percent) => _ = emit("heap.progress", new HeapProgressData(requestId, phase, percent));
                return view;
            }
            // Graph analysis is heavy: never together with a recording, a capture or a CPU analysis.
            using var heavy = IsAnalysis(type) ? gate.Enter("heap analysis") : null;

            switch (type)
            {
                case "heap.summary":
                    var info = SnapshotStore.Find(p.SessionsDir, p.WorkspaceKey, p.SessionId, p.SnapshotId).Info;
                    return Load(p.SnapshotId).Summary(info, p);
                case "heap.types": return Load(p.SnapshotId).Types(p);
                case "heap.instances": return Load(p.SnapshotId).Instances(p);
                case "heap.object": return Load(p.SnapshotId).Object(p);
                case "heap.diff":
                    var a = Load(p.A);
                    return HeapView.Diff(a, Load(p.B), p);
                case "heap.trend":
                    if (p.Ids is not { Length: >= 3 and <= 20 }) throw new ProtocolException("E_BAD_REQUEST", "`ids` takes 3 to 20 snapshots, oldest first.");
                    var partial = false;
                    var series = p.Ids.Select(id =>
                    {
                        var view = Load(id);
                        partial |= view.Partial;
                        return view.TypeTotals(p.IncludeGarbage);
                    }).ToList();
                    return HeapView.Trend(series, partial, p);
                case "heap.paths": return await Task.Run(() => Load(p.SnapshotId).Paths(p), ct).ConfigureAwait(false);
                case "heap.dominators": return await Task.Run(() => Load(p.SnapshotId).DominatorRows(p), ct).ConfigureAwait(false);
                case "heap.retainedByType": return await Task.Run(() => Load(p.SnapshotId).RetainedByType(p), ct).ConfigureAwait(false);
                case "heap.topRetained": return await Task.Run(() => Load(p.SnapshotId).TopRetained(p), ct).ConfigureAwait(false);
                case "heap.findings":
                    return await Task.Run(() =>
                    {
                        var older = string.IsNullOrEmpty(p.A) ? null : Load(p.A);
                        return Load(p.SnapshotId).Findings(older, p);
                    }, ct).ConfigureAwait(false);
                case "heap.leakCandidates": return await Task.Run(() => LeakCandidates(p, Load), ct).ConfigureAwait(false);
                default: throw new ProtocolException("E_UNKNOWN_TYPE", type);
            }
        }
        catch (KHeapException e) { throw new ProtocolException("E_SNAPSHOT_CORRUPT", e.Message); }
        finally
        {
            // Give the temporary graph arrays back to the system between analyses.
            if (IsAnalysis(type)) GC.Collect(GC.MaxGeneration, GCCollectionMode.Aggressive, blocking: true, compacting: true);
            _lock.Release();
        }
    }

    private static bool IsAnalysis(string type) =>
        type is "heap.paths" or "heap.dominators" or "heap.retainedByType" or "heap.topRetained" or "heap.findings" or "heap.leakCandidates";

    private const int PathsForCandidates = 10;

    /// <summary>Loads the snapshots one after the other (only two stay in memory).</summary>
    public static HeapLeakResult LeakCandidates(HeapParams p, Func<string?, HeapView> load)
    {
        if (p.Ids is not { Length: >= 2 and <= 20 }) throw new ProtocolException("E_BAD_REQUEST", "`ids` takes 2 to 20 snapshots, oldest first.");
        var minCount = p.MinGrowthCount is >= 0 and var c ? c : LeakDetector.DefaultMinGrowthCount;
        var minBytes = p.MinGrowthBytes is >= 0 and var b ? b : LeakDetector.DefaultMinGrowthBytes;
        var partial = false;
        var series = p.Ids.Select(id =>
        {
            var view = load(id);
            partial |= view.Partial;
            return new SnapshotTotals(view.TypeTotals(false));
        }).ToList();
        var found = LeakDetector.Find(series, minCount, minBytes, p.UserModules);
        var page = found.Skip(Math.Max(0, p.Offset)).Take(p.Limit <= 0 ? 20 : Math.Min(p.Limit, 100)).ToList();

        var notes = new List<string> { "Candidates are Suspected: growth can also be a cache filling up or work in progress." };
        if (p.Ids.Length == 2) notes.Add("With only two snapshots, repeat the action and take a third one for a more reliable answer.");
        if (partial) notes.Add("A snapshot is partial: growth may be over- or understated.");

        var before = load(p.Ids[0]).RetainedByName();
        var last = load(p.Ids[^1]);
        var rows = new List<LeakCandidate>();
        foreach (var g in page)
        {
            if (last.TypeIdOf(g.Type, g.Module) is not { } type) continue;
            last.Dominators();
            var retained = last.RetainedPerType();
            var path = rows.Count < PathsForCandidates ? last.TypePaths(type, 1, 32, false).Groups.FirstOrDefault() : null;
            var why = path is null ? "No retention path was computed for this type."
                : "Still in memory: " + string.Join(", ", path.FriendlySteps.Take(3).Select((s, i) => i == 0 ? char.ToLowerInvariant(s[0]) + s[1..] : s)) + ".";
            rows.Add(new LeakCandidate(type, g.Type, g.Module, g.Counts, g.Bytes, g.GrowthCount, g.GrowthBytes,
                retained is null || before is null ? null : (long)retained[type] - before.GetValueOrDefault((g.Type, g.Module)),
                g.Confidence, true, g.IsUserType, why, path));
        }
        var ranked = rows.OrderByDescending(r => r.IsUserType).ThenByDescending(r => r.RetainedGrowthBytes ?? r.GrowthBytes).ThenBy(r => r.Type, StringComparer.Ordinal).ToList();
        return new(found.Count, ranked, p.Ids.Length, p.Ids.Length == 2, new(minCount, minBytes), partial, notes);
    }

    private HeapView View(string path)
    {
        var at = _views.FindIndex(v => v.Path == path);
        if (at >= 0)
        {
            var hit = _views[at];
            _views.RemoveAt(at);
            _views.Add(hit);
            return hit.View;
        }
        if (_views.Count >= 2) Forget(_views[0].Path);
        if (!File.Exists(path)) throw new ProtocolException("E_SNAPSHOT_CORRUPT", "The snapshot has no heap file.");
        var view = new HeapView(path);
        _views.Add((path, view));
        return view;
    }

    private void Forget(string path)
    {
        var at = _views.FindIndex(v => v.Path == path);
        if (at < 0) return;
        _views[at].View.Dispose();
        _views.RemoveAt(at);
    }

    public void Dispose()
    {
        foreach (var v in _views) v.View.Dispose();
        _views.Clear();
    }
}

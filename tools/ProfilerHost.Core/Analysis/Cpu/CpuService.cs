using ProfilerHost.Core.Analysis.Events;
using ProfilerHost.Core.Analysis.Symbols;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;

namespace ProfilerHost.Core.Analysis.Cpu;

/// <summary>Builds the cache of a session once, keeps the last one loaded and answers queries.</summary>
public sealed class CpuService(HeavyWorkGate gate, Func<string, object, Task> emit, HostLog log) : IDisposable
{
    public const string CacheDir = "cache";
    public const string CacheFile = "cpu.kca";
    public const string EventCacheFile = "events.kev";
    private const long MinimumFreeRam = 450L * 1024 * 1024;

    private readonly SemaphoreSlim _lock = new(1, 1);
    private readonly SymbolResolver _symbols = new();
    private (string Dir, DateTime Stamp, CpuViews Views, RuntimeViews Runtime)? _loaded;

    public async Task<AnalyzeResult> AnalyzeAsync(SessionRefParams p, long requestId, CancellationToken ct)
    {
        await _lock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            await LoadAsync(p.SessionsDir ?? "", p.WorkspaceKey ?? "", p.SessionId, requestId, ct).ConfigureAwait(false);
            return new(SessionStore.Open(p.SessionsDir!, p.WorkspaceKey!, p.SessionId));
        }
        finally { _lock.Release(); }
    }

    public async Task<QueryResult> QueryAsync(QueryParams q, long requestId, CancellationToken ct)
    {
        await _lock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            if (q.View == "cpu.diff") return await DiffAsync(q, requestId, ct).ConfigureAwait(false);
            var views = await LoadAsync(q.SessionsDir, q.WorkspaceKey, q.SessionId, requestId, ct).ConfigureAwait(false);
            var result = RuntimeViews.Handles(q.View) ? _loaded!.Value.Runtime.Query(q, ct) : views.Query(q, ct);
            // A recording that was cut off is incomplete even when nothing was counted as lost.
            return SessionStore.Open(q.SessionsDir, q.WorkspaceKey, q.SessionId).Partial ? result with { Partial = true } : result;
        }
        finally { _lock.Release(); }
    }

    /// <summary>
    /// `cpu.diff`: per-method change between the baseline (`compareSessionId`) and the open recording. Only one cache is in memory at a
    /// time: the baseline is reduced to a small per-method table first, then the open recording is loaded (and stays loaded).
    /// Call with the service lock held.
    /// </summary>
    private async Task<QueryResult> DiffAsync(QueryParams q, long requestId, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(q.CompareSessionId)) throw new ProtocolException("E_BAD_REQUEST", "`compareSessionId` is required for cpu.diff.");
        if (q.CompareSessionId == q.SessionId) throw new ProtocolException("E_BAD_REQUEST", "Pick a different recording to compare with.");
        var limit = q.Limit <= 0 ? 100 : Math.Min(q.Limit, 500);
        var offset = Math.Max(0, q.Offset);

        var baseline = await ReduceAsync(q, q.CompareSessionId, requestId, ct).ConfigureAwait(false);
        var nowViews = await LoadAsync(q.SessionsDir, q.WorkspaceKey, q.SessionId, requestId, ct).ConfigureAwait(false);
        var (now, nowUs, nowSamples) = nowViews.Shares(q, ct);
        var all = CpuDiff.Compute(baseline.Shares, baseline.TotalUs, now, nowUs);
        if (q.Filter is { Length: > 0 }) all = all.Where(r => r.Key.Contains(q.Filter, StringComparison.OrdinalIgnoreCase)).ToList();

        var page = all.Skip(offset).Take(limit)
            .Select(object (r) => r.Status == "onlyBefore" ? r : r with { Method = nowViews.Method(r.Method.MethodId, q) })
            .ToList();
        var summary = nowViews.SummaryOf(q, ct);
        var session = SessionStore.Open(q.SessionsDir, q.WorkspaceKey, q.SessionId);
        var lost = Math.Max(nowViews.Data.Meta.LostEvents, baseline.LostEvents);
        return new QueryResult("cpu.diff", all.Count, offset, page, null, "wall", lost, lost > 0 || baseline.Partial || session.Partial || nowViews.Data.Meta.Capped, summary)
        {
            Info = new DiffInfo(q.CompareSessionId, Math.Round(baseline.TotalUs / 1000.0, 3), baseline.TotalSamples, summary.TotalMs, nowSamples),
        };
    }

    private async Task<(Dictionary<string, MethodShare> Shares, long TotalUs, long TotalSamples, long LostEvents, bool Partial)> ReduceAsync(
        QueryParams q, string sessionId, long requestId, CancellationToken ct)
    {
        var views = await LoadAsync(q.SessionsDir, q.WorkspaceKey, sessionId, requestId, ct).ConfigureAwait(false);
        var (shares, us, samples) = views.Shares(q, ct);
        var partial = SessionStore.Open(q.SessionsDir, q.WorkspaceKey, sessionId).Partial || views.Data.Meta.Capped;
        return (shares, us, samples, views.Data.Meta.LostEvents, partial);
    }

    /// <summary>`insights.list`: loads (or builds) the caches of the session and reads everything the insight rules need from them.</summary>
    public async Task<Insights.InsightInput> BuildInsightInputAsync(Insights.InsightsParams p, long requestId, CancellationToken ct)
    {
        await _lock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            await LoadAsync(p.SessionsDir, p.WorkspaceKey, p.SessionId, requestId, ct).ConfigureAwait(false);
            var session = SessionStore.Open(p.SessionsDir, p.WorkspaceKey, p.SessionId);
            return Insights.InsightInputBuilder.Build(_loaded!.Value.Runtime, session, p, ct);
        }
        finally { _lock.Release(); }
    }

    public async Task<SymbolsResult> ResolveAsync(SymbolsParams p, long requestId, CancellationToken ct)
    {
        if (p.MethodIds is not { Length: <= 200 }) throw new ProtocolException("E_BAD_REQUEST", "`methodIds` takes at most 200 ids.");
        await _lock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            var views = await LoadAsync(p.SessionsDir, p.WorkspaceKey, p.SessionId, requestId, ct).ConfigureAwait(false);
            var q = new QueryParams { UserModules = p.UserModules, OutputDirs = p.OutputDirs };
            return new(p.MethodIds.Where(i => i >= 0 && i < views.Data.Methods.Length).Select(i => views.Method(i, q)).ToList());
        }
        finally { _lock.Release(); }
    }

    private async Task<CpuViews> LoadAsync(string sessionsDir, string workspaceKey, string sessionId, long requestId, CancellationToken ct)
    {
        var session = SessionStore.Open(sessionsDir, workspaceKey, sessionId);
        var dir = SessionStore.SessionDir(sessionsDir, workspaceKey, sessionId);
        var trace = Path.Combine(dir, SessionStore.TraceFile);
        var cache = Path.Combine(dir, CacheDir, CacheFile);
        var eventCache = Path.Combine(dir, CacheDir, EventCacheFile);
        if (_loaded is { } l && l.Dir == dir && File.Exists(cache) && File.GetLastWriteTimeUtc(cache) == l.Stamp) return l.Views;
        _loaded = null;

        var data = File.Exists(cache) && File.GetLastWriteTimeUtc(cache) >= File.GetLastWriteTimeUtc(trace) ? CpuData.TryLoad(cache) : null;
        var events = data is null ? null : EventCache.TryLoad(eventCache);
        if (data is null || events is null)
        {
            // The background task owns the gate and the session lock: a cancelled request is answered at once, and
            // nothing else heavy starts until the work really ended.
            var build = Task.Run(() => Build(session, dir, trace, cache, eventCache, requestId, ct), CancellationToken.None);
            _ = build.ContinueWith(t => log.Warn("analysis: " + t.Exception!.InnerException!.Message), CancellationToken.None,
                TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
            await build.WaitAsync(ct).ConfigureAwait(false);
            data = CpuData.TryLoad(cache) ?? throw new ProtocolException("E_SESSION_CORRUPT", "The analysis cache could not be read back.");
            events = EventCache.TryLoad(eventCache) ?? throw new ProtocolException("E_SESSION_CORRUPT", "The event cache could not be read back.");
        }
        var views = new CpuViews(data, _symbols);
        _loaded = (dir, File.GetLastWriteTimeUtc(cache), views, new RuntimeViews(views, events, _symbols, dir));
        return views;
    }

    private void Build(SessionInfo session, string dir, string trace, string cache, string eventCache, long requestId, CancellationToken ct)
    {
        using var heavy = gate.Enter("analysis");
        using var trim = new ReleaseMemory();
        if (SessionStore.IsLocked(dir)) throw new ProtocolException("E_BUSY", "This session is still being recorded.");
        using var held = SessionStore.Lock(dir);
        var file = new FileInfo(trace);
        if (!file.Exists || file.Length == 0) throw new ProtocolException("E_SESSION_CORRUPT", "The session has no trace.");
        var memory = GC.GetGCMemoryInfo();
        var free = memory.TotalAvailableMemoryBytes - memory.MemoryLoadBytes;
        if (memory.MemoryLoadBytes > 0 && free < MinimumFreeRam)
            throw new ProtocolException("E_LOW_MEMORY", $"Analysis needs about {MinimumFreeRam >> 20} MB; {free >> 20} MB are free.");
        Directory.CreateDirectory(Path.GetDirectoryName(cache)!);
        if (FreeDisk(dir) is { } disk && disk < file.Length * 14)
            throw new ProtocolException("E_LOW_DISK", $"Analysis needs about {file.Length * 14 >> 20} MB of temporary disk space.");

        try
        {
            TraceReader.Build(trace, cache, eventCache, p => _ = emit("analyze.progress", new AnalyzeProgressData(requestId, p.Phase, p.Percent, p.EventsRead)), ct);
        }
        // A cut-off file ends in EndOfStreamException; other I/O errors (disk full) keep their own message.
        catch (Exception e) when (e is not (OperationCanceledException or ProtocolException or OutOfMemoryException or IOException) || e is EndOfStreamException)
        {
            log.Error("analysis failed: " + e);
            throw new ProtocolException("E_SESSION_CORRUPT", "The trace could not be read: " + e.Message);
        }
        var data = CpuData.TryLoad(cache) ?? throw new ProtocolException("E_SESSION_CORRUPT", "The analysis cache could not be read back.");
        // Re-read: deleting a snapshot is not gated and may have changed `snapshotIds` during the analysis.
        SessionStore.Update(dir, current => current with
        {
            State = current.State == "saved" ? "analyzed" : current.State,
            SampleCount = data.Meta.SampleCount,
            SampleIntervalMsMedian = data.Meta.MedianIntervalMs,
            LostEvents = Math.Max(current.LostEvents ?? 0, data.Meta.LostEvents),
        });
    }

    /// <summary>The conversion leaves a large heap behind; give it back so an idle host stays small.</summary>
    private readonly struct ReleaseMemory : IDisposable
    {
        public void Dispose() => GC.Collect(GC.MaxGeneration, GCCollectionMode.Aggressive, blocking: true, compacting: true);
    }

    private static long? FreeDisk(string path)
    {
        try { return new DriveInfo(Path.GetPathRoot(path)!).AvailableFreeSpace; }
        catch (Exception e) when (e is ArgumentException or IOException or UnauthorizedAccessException) { return null; }
    }

    public void Dispose() => _symbols.Dispose();
}

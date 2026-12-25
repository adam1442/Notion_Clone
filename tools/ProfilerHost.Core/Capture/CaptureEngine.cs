using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;

namespace ProfilerHost.Core.Capture;

/// <summary>Recording, analysis and snapshots are mutually exclusive (weak PCs). Later agents use the same gate.</summary>
public sealed class HeavyWorkGate
{
    private string? _owner;

    public IDisposable Enter(string what)
    {
        var current = Interlocked.CompareExchange(ref _owner, what, null);
        if (current is not null) throw new ProtocolException("E_BUSY", $"A {current} is already running.");
        return new Release(this);
    }

    private sealed class Release(HeavyWorkGate gate) : IDisposable
    {
        private HeavyWorkGate? _gate = gate;
        public void Dispose()
        {
            if (Interlocked.Exchange(ref _gate, null) is { } g) Volatile.Write(ref g._owner, null);
        }
    }
}

public sealed record SessionStartResult(string SessionId, int Pid);
public sealed record SessionRefParams(string SessionId, string? SessionsDir = null, string? WorkspaceKey = null);
public sealed record SessionListParams(string SessionsDir, string WorkspaceKey, int Offset, int Limit);
public sealed record SessionResult(SessionInfo Session);
public sealed record LiveSubscribeParams(int Pid, int IntervalMs);
public sealed record LiveSubscribeResult(string SubscriptionId);
public sealed record LiveUnsubscribeParams(string SubscriptionId);

/// <summary>Owns the one active recording and the one live subscription of this host.</summary>
public sealed class CaptureEngine(Func<string, object, Task> emit, HostLog log, HeavyWorkGate? gate = null) : IAsyncDisposable
{
    private readonly HeavyWorkGate _gate = gate ?? new HeavyWorkGate();
    private readonly SemaphoreSlim _liveLock = new(1, 1);
    private readonly Dictionary<string, Task<SessionInfo>> _finished = new(StringComparer.Ordinal);
    private volatile Recording? _active;
    private string? _ended;
    private LiveMonitor? _live;

    public async Task<Recording> StartAsync(SessionStartParams p, CancellationToken ct)
    {
        var slot = _gate.Enter("recording");
        Recording recording;
        try
        {
            recording = await Recording.StartAsync(p, emit, log, done =>
            {
                lock (_finished)
                {
                    _ended = done.SessionId;
                    _active = null;
                }
                try { SessionStore.EnforceQuota(p.SessionsDir, done.Settings.QuotaMB * 1024L * 1024, new HashSet<string> { done.SessionId }); }
                catch (Exception e) { log.Warn("quota: " + e.Message); }
                slot.Dispose();
            }, ct).ConfigureAwait(false);
        }
        catch { slot.Dispose(); throw; }
        lock (_finished)
        {
            _finished[recording.SessionId] = recording.Completion;
            if (_ended != recording.SessionId) _active = recording; // it may already be over
        }
        return recording;
    }

    /// <summary>Also answers for a recording that already ended by itself (duration, app exit).</summary>
    public async Task<SessionInfo> StopAsync(string sessionId, CancellationToken ct)
    {
        Task<SessionInfo>? completion;
        lock (_finished) _finished.TryGetValue(sessionId ?? "", out completion);
        if (completion is null) throw new ProtocolException("E_SESSION_NOT_FOUND", $"No recording '{sessionId}' in this profiler process.");
        if (_active is { } active && active.SessionId == sessionId) active.RequestStop();
        return await completion.WaitAsync(ct).ConfigureAwait(false);
    }

    public void Delete(SessionRefParams p)
    {
        if (_active?.SessionId == p.SessionId) throw new ProtocolException("E_BUSY", "This session is still being recorded.");
        SessionStore.Delete(p.SessionsDir ?? "", p.WorkspaceKey ?? "", p.SessionId);
    }

    public async Task<string> SubscribeAsync(LiveSubscribeParams p, CancellationToken ct)
    {
        await _liveLock.WaitAsync(ct).ConfigureAwait(false);
        try
        {
            // One subscription: a new one replaces the old one.
            if (_live is not null) await _live.DisposeAsync().ConfigureAwait(false);
            _live = null;
            _live = await LiveMonitor.StartAsync(p.Pid, p.IntervalMs, emit, ct).ConfigureAwait(false);
            return _live.Id;
        }
        finally { _liveLock.Release(); }
    }

    public async Task UnsubscribeAsync(string subscriptionId)
    {
        await _liveLock.WaitAsync().ConfigureAwait(false);
        try
        {
            if (_live?.Id != subscriptionId) return;
            await _live.DisposeAsync().ConfigureAwait(false);
            _live = null;
        }
        finally { _liveLock.Release(); }
    }

    /// <summary>On shutdown: stop and save the recording so that nothing is lost and no EventPipe session stays open.</summary>
    public async ValueTask DisposeAsync()
    {
        if (_active is { } active)
        {
            active.RequestStop();
            await Task.WhenAny(active.Completion, Task.Delay(TimeSpan.FromSeconds(60))).ConfigureAwait(false);
        }
        if (_live is not null) await _live.DisposeAsync().ConfigureAwait(false);
        _live = null;
    }
}

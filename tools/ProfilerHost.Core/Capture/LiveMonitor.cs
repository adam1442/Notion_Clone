using System.Diagnostics;
using System.Diagnostics.Tracing;
using Microsoft.Diagnostics.NETCore.Client;
using Microsoft.Diagnostics.Tracing;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Capture;

/// <summary>`null` = the runtime did not provide the counter; never 0 for unknown.</summary>
public sealed record LiveSample(
    string SubscriptionId, long TMs, long DroppedSamples, double? CpuPercent, long? WorkingSetBytes, long? GcHeapBytes,
    double? AllocBytesPerSec, long? Gen0, long? Gen1, long? Gen2, double? ExceptionsPerSec, long? ThreadCount,
    long? ThreadPoolQueue, double? LockContentionsPerSec, double? TimeInGcPercent);

public sealed record LiveEnded(string SubscriptionId, ErrorInfo? Reason);

/// <summary>Turns one batch of System.Runtime EventCounters into a <see cref="LiveSample"/>. Pure, so it is unit-tested.</summary>
public static class LiveCounters
{
    /// <summary>values: counter name → (value = Mean or Increment, seconds the increment covers).</summary>
    public static LiveSample ToSample(string id, long tMs, long dropped, IReadOnlyDictionary<string, (double Value, double Seconds)> values)
    {
        double? Get(string name) => values.TryGetValue(name, out var v) && double.IsFinite(v.Value) ? v.Value : null;
        double? Rate(string name) => values.TryGetValue(name, out var v) && double.IsFinite(v.Value) ? v.Value / (v.Seconds > 0 ? v.Seconds : 1) : null;
        long? Whole(string name) => Get(name) is { } v ? (long)Math.Round(v) : null;
        // The runtime reports these two in MB of 1 000 000 bytes.
        long? Bytes(string name) => Get(name) is { } v ? (long)Math.Round(v * 1_000_000) : null;
        return new LiveSample(id, tMs, dropped, Get("cpu-usage"), Bytes("working-set"), Bytes("gc-heap-size"), Rate("alloc-rate"),
            Whole("gen-0-gc-count"), Whole("gen-1-gc-count"), Whole("gen-2-gc-count"), Rate("exception-count"),
            Whole("threadpool-thread-count"), Whole("threadpool-queue-length"), Rate("monitor-lock-contention-count"), Get("time-in-gc"));
    }
}

/// <summary>A counters-only EventPipe session, independent of (and much cheaper than) a recording.</summary>
public sealed class LiveMonitor : IAsyncDisposable
{
    private readonly object _gate = new();
    private readonly Dictionary<string, (double, double)> _batch = new(StringComparer.Ordinal);
    private readonly Stopwatch _clock = Stopwatch.StartNew();
    private readonly Func<string, object, Task> _emit;
    private readonly EventPipeSession _session;
    private Action<string>? _ended;
    private Task _sending = Task.CompletedTask;
    private Task _reading = Task.CompletedTask;
    private long _dropped;
    private bool _stopping;

    public string Id { get; } = "live-" + Guid.NewGuid().ToString("n")[..8];

    private LiveMonitor(EventPipeSession session, Func<string, object, Task> emit) => (_session, _emit) = (session, emit);

    /// <param name="ended">Called with the id when the stream ends by itself, so that the owner can dispose the monitor.</param>
    public static async Task<LiveMonitor> StartAsync(int pid, int intervalMs, Func<string, object, Task> emit, CancellationToken ct,
        Action<string>? ended = null)
    {
        var (_, process) = await TargetInspector.AttachAsync(pid, ct).ConfigureAwait(false);
        process.Dispose();
        var provider = CaptureProfiles.CounterProvider(Math.Max(1, (int)Math.Ceiling(intervalMs / 1000.0))).ToEventPipe();
        var session = await new DiagnosticsClient(pid)
            .StartEventPipeSessionAsync([provider], requestRundown: false, circularBufferMB: 4, ct).ConfigureAwait(false);
        var monitor = new LiveMonitor(session, emit) { _ended = ended };
        monitor._reading = Task.Factory.StartNew(monitor.Read, CancellationToken.None, TaskCreationOptions.LongRunning, TaskScheduler.Default);
        return monitor;
    }

    private void Read()
    {
        ErrorInfo? reason = null;
        try
        {
            using var source = new EventPipeEventSource(_session.EventStream);
            source.Dynamic.All += OnEvent;
            source.Process();
        }
        catch (Exception e)
        {
            reason = ErrorCatalog.Create("E_PARTIAL", e.Message);
        }
        if (_stopping) return;
        _ = _emit("live.ended", new LiveEnded(Id, reason ?? ErrorCatalog.Create("E_TARGET_EXITED", "The app closed.")));
        _ended?.Invoke(Id);
    }

    private void OnEvent(TraceEvent data)
    {
        if (data.ProviderName != CaptureProfiles.Counters || data.EventName != "EventCounters") return;
        if (data.PayloadValue(0) is not IDictionary<string, object> outer || !outer.TryGetValue("Payload", out var inner)) return;
        if (inner is not IDictionary<string, object> payload || !payload.TryGetValue("Name", out var name)) return;
        if (!payload.TryGetValue("Increment", out var raw) && !payload.TryGetValue("Mean", out raw)) return;
        var seconds = payload.TryGetValue("IntervalSec", out var i) ? Convert.ToDouble(i) : 1;
        lock (_gate)
        {
            // The counters of one interval arrive together; send them shortly after the first one.
            if (_batch.Count == 0) _ = Task.Delay(250).ContinueWith(_ => Flush(), TaskScheduler.Default);
            _batch[(string)name] = (Convert.ToDouble(raw), seconds);
        }
    }

    private void Flush()
    {
        lock (_gate)
        {
            if (_batch.Count == 0 || _stopping) return;
            // Back-pressure: while the IDE has not taken the previous sample, drop this one and say so.
            if (!_sending.IsCompleted) _dropped++;
            else _sending = _emit("live.sample", LiveCounters.ToSample(Id, _clock.ElapsedMilliseconds, _dropped, _batch));
            _batch.Clear();
        }
    }

    public async ValueTask DisposeAsync()
    {
        _stopping = true;
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        try { await _session.StopAsync(timeout.Token).ConfigureAwait(false); }
        catch (Exception) { /* the target may be gone */ }
        await Task.WhenAny(_reading, Task.Delay(5000)).ConfigureAwait(false);
        _session.Dispose();
    }
}

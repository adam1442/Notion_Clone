using System.Collections.Concurrent;
using System.Threading.Channels;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Display;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Perf;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Threading;

/// <summary>Counters for tests and for the status bar. Written by the worker thread, read anywhere (each field on its own).</summary>
public readonly record struct StrokeWorkerStats(long Messages, long ExtendCalls, long PointsProcessed, long Dropped, long Deliveries);

/// <summary>
/// Runs the brush on a background thread so the UI thread only reads the pen and paints frames (lesson 34).
///
///   UI thread                                   worker thread (ONE; the runner is single-threaded by design)
///   ─────────                                   ─────────────
///   Begin / Extend / Tick / End / Cancel  ───►  Channel&lt;StrokeMessage&gt; ──► merge neighbouring Points ──► CpuStrokeRunner (under Gate)
///   TryBeginRead … EndRead (display flush) ◄─ shares Gate                                  │ DabTouched
///   DrainOutbox (posted to <see cref="IUiScheduler"/>)  ◄──── outbox: Dirty tiles, Finished, Cancelled, Faulted ◄─┘
///
/// Rules (OUR design):
///  1. Points are never dropped or reordered; only merged (one Extend for several messages gives the same End result: a test proves it).
///     A bounded channel with DropOldest would lose pen points and change the stroke, so the channel is unbounded (a message is a few dozen bytes).
///  2. Cancel is immediate: it raises <see cref="Generation"/>, so everything queued earlier is skipped without running; then the worker undoes the running stroke.
///  3. The worker never touches UI objects or the undo stack. Results come back through the outbox, which only runs on the UI thread.
///  4. The UI thread never waits for a brush step: it reads the layers with <see cref="TryBeginRead"/>; if the worker is mid-step it skips this frame.
///     The worker gives the reader priority between steps (a short, capped pause), otherwise a busy worker could starve the display.
/// </summary>
public sealed class StrokeWorker : IDisposable
{
    private const int ReaderPauseMs = 34;      // ≈ two frames; after that the worker continues even if nobody comes to read (window minimised)

    private readonly CpuStrokeRunner _runner;
    private readonly IUiScheduler _ui;
    private readonly Channel<StrokeMessage> _channel = Channel.CreateUnbounded<StrokeMessage>(new UnboundedChannelOptions { SingleReader = true, SingleWriter = false });
    private readonly ConcurrentQueue<Action> _outbox = new();
    private readonly object _gate = new();
    private readonly object _idleLock = new();
    private readonly object _dirtyLock = new();
    private readonly Task _loop;

    private DirtyTileSet _dirtyFront;           // the worker marks here (under _dirtyLock)
    private DirtyTileSet _dirtyBack;            // the UI thread reads here (swap under _dirtyLock)
    private bool _dirtyQueued;
    private int _drainPosted;
    private int _generation;
    private int _pending;                       // messages written and not yet fully processed
    private int _readerWaiting;
    private int _disposed;
    private long _messages, _extendCalls, _points, _dropped, _deliveries;
    private readonly StrokeMeter _meter = new();   // lesson 42: touched only by the worker thread, under _gate
    private StrokeMetrics? _lastStroke;

    public StrokeWorker(CpuStrokeRunner runner, TileGrid grid, IUiScheduler ui)
    {
        _runner = runner ?? throw new ArgumentNullException(nameof(runner));
        _ui = ui ?? throw new ArgumentNullException(nameof(ui));
        ArgumentNullException.ThrowIfNull(grid);
        _dirtyFront = new DirtyTileSet(grid);
        _dirtyBack = new DirtyTileSet(grid);
        _runner.DabTouched += OnDabTouched;
        _loop = Task.Run(LoopAsync);
    }

    /// <summary>Tiles the worker changed. Raised on the UI thread; the set is reused afterwards, so copy what you need (marking it into another set is the normal use).</summary>
    public event Action<DirtyTileSet>? Dirty;

    /// <summary>A stroke ended (also "nothing changed" and "could not start"). UI thread. Push <see cref="StrokeOutcome.Command"/> to the undo stack here.</summary>
    public event Action<StrokeOutcome>? Finished;

    /// <summary>The stroke was cancelled and the layer is restored. UI thread.</summary>
    public event Action? Cancelled;

    /// <summary>The runner threw. UI thread. The worker is still alive; the stroke is abandoned.</summary>
    public event Action<Exception>? Faulted;

    public int Generation => Volatile.Read(ref _generation);

    /// <summary>Lesson 42: what the last COMPLETED stroke cost the brush thread (null before the first). Safe to read from any thread; it is set before <see cref="Finished"/> is queued.</summary>
    public StrokeMetrics? LastStroke => Volatile.Read(ref _lastStroke);

    public StrokeWorkerStats Stats => new(Interlocked.Read(ref _messages), Interlocked.Read(ref _extendCalls), Interlocked.Read(ref _points), Interlocked.Read(ref _dropped), Interlocked.Read(ref _deliveries));

    /// <summary>True while the worker has queued work or results are waiting for the UI thread. Undo / Save / a new document must wait for false.</summary>
    public bool IsBusy => Volatile.Read(ref _pending) > 0 || !_outbox.IsEmpty;

    // ───────────── UI thread: sending ─────────────

    public void Begin(Layer layer, BrushSettings brush, StrokePoint first, SelectionMask? selection, ulong? seed = null) =>
        Send(new StrokeMessage(StrokeMessageKind.Begin, Generation, layer, brush.Clone(), [first], selection, seed));

    public void Extend(StrokePoint[] points)
    {
        if (points.Length > 0) Send(new StrokeMessage(StrokeMessageKind.Points, Generation, Points: points));
    }

    public void Tick(float seconds) => Send(new StrokeMessage(StrokeMessageKind.Tick, Generation, Seconds: seconds));

    public void End() => Send(new StrokeMessage(StrokeMessageKind.End, Generation));

    /// <summary>Esc. Everything queued before this call is dropped; the running stroke is undone on the worker; <see cref="Cancelled"/> follows.</summary>
    public void Cancel()
    {
        int generation = Interlocked.Increment(ref _generation);
        Send(new StrokeMessage(StrokeMessageKind.Cancel, generation));
    }

    private void Send(StrokeMessage message)
    {
        ObjectDisposedException.ThrowIf(Volatile.Read(ref _disposed) != 0, this);
        Interlocked.Increment(ref _pending);
        if (!_channel.Writer.TryWrite(message)) Interlocked.Decrement(ref _pending);
    }

    // ───────────── UI thread: reading the layers while the worker may be busy ─────────────

    /// <summary>Non-blocking. True: the worker is between steps and cannot start one until <see cref="EndRead"/>. False: skip this frame (the tiles stay dirty).</summary>
    public bool TryBeginRead()
    {
        if (Monitor.TryEnter(_gate))
        {
            Volatile.Write(ref _readerWaiting, 0);
            return true;
        }

        Volatile.Write(ref _readerWaiting, 1);   // tells the worker: let me in after your current step
        return false;
    }

    public void EndRead() => Monitor.Exit(_gate);

    // ───────────── UI thread: results ─────────────

    /// <summary>Runs the results that are waiting, in order, on the calling thread (the UI thread). The posted drain does the same later and finds nothing.</summary>
    public void DrainOutbox()
    {
        Volatile.Write(ref _drainPosted, 0);
        while (_outbox.TryDequeue(out Action? action)) action();
    }

    /// <summary>Waits (blocking!) until the queue is empty, then runs the waiting results. Use before Save, Export, Undo, closing a document.</summary>
    public bool FlushToUi(TimeSpan? timeout = null)
    {
        bool idle = WaitIdle(timeout ?? TimeSpan.FromSeconds(10));
        DrainOutbox();
        return idle;
    }

    public bool WaitIdle(TimeSpan timeout)
    {
        DateTime end = DateTime.UtcNow + timeout;
        lock (_idleLock)
        {
            while (_pending > 0)
            {
                TimeSpan left = end - DateTime.UtcNow;
                if (left <= TimeSpan.Zero || !Monitor.Wait(_idleLock, left)) return _pending == 0;
            }
        }

        return true;
    }

    // ───────────── worker thread ─────────────

    private void OnDabTouched(PixelRect rect)
    {
        bool post;
        lock (_dirtyLock)
        {
            _dirtyFront.Mark(rect);
            post = !_dirtyQueued;
            _dirtyQueued = true;
        }

        if (post) ToUi(DeliverDirty);
    }

    private void DeliverDirty()
    {
        DirtyTileSet batch;
        lock (_dirtyLock)
        {
            (_dirtyFront, _dirtyBack) = (_dirtyBack, _dirtyFront);   // swap: the worker goes on with an empty set
            _dirtyQueued = false;
            batch = _dirtyBack;
        }

        Interlocked.Increment(ref _deliveries);
        try { Dirty?.Invoke(batch); }
        finally { batch.Clear(); }
    }

    private void ToUi(Action action)
    {
        _outbox.Enqueue(action);
        if (Interlocked.Exchange(ref _drainPosted, 1) == 0) _ui.Post(DrainOutbox);
    }

    private async Task LoopAsync()
    {
        var batch = new List<StrokeMessage>(16);
        var merged = new List<StrokePoint>(256);
        while (await _channel.Reader.WaitToReadAsync().ConfigureAwait(false))
        {
            batch.Clear();
            while (_channel.Reader.TryRead(out StrokeMessage? message)) batch.Add(message);

            for (int i = 0; i < batch.Count;)
            {
                StrokeMessage m = batch[i];
                if (m.Kind != StrokeMessageKind.Cancel && m.Generation != Generation)
                {
                    Interlocked.Increment(ref _dropped);
                    i++;
                    continue;
                }

                int next = i + 1;
                StrokePoint[]? points = m.Points;
                if (m.Kind == StrokeMessageKind.Points)
                {
                    merged.Clear();
                    merged.AddRange(m.Points!);
                    while (next < batch.Count && batch[next].Kind == StrokeMessageKind.Points && batch[next].Generation == m.Generation)
                    {
                        merged.AddRange(batch[next].Points!);
                        next++;
                    }

                    points = [.. merged];
                }

                Interlocked.Add(ref _messages, next - i);
                Process(m, points);
                WaitForReader();
                i = next;
            }

            lock (_idleLock)
            {
                _pending -= batch.Count;
                Monitor.PulseAll(_idleLock);
            }
        }
    }

    private void WaitForReader()
    {
        int waited = 0;
        while (Volatile.Read(ref _readerWaiting) == 1 && waited < ReaderPauseMs && Volatile.Read(ref _disposed) == 0)
        {
            Thread.Sleep(1);
            waited++;
        }
    }

    private void Process(StrokeMessage m, StrokePoint[]? points)
    {
        try
        {
            lock (_gate)
            {
                StrokeMeter.Mark mark = _meter.Start();
                bool measured = false;
                switch (m.Kind)
                {
                    case StrokeMessageKind.Begin:
                        _meter.Reset();
                        mark = _meter.Start();
                        StrokeCommitStatus status = _runner.Begin(m.Layer, m.Brush!, m.Points![0], m.Selection, m.Seed);
                        if (status != StrokeCommitStatus.Committed) ToUi(() => Finished?.Invoke(new StrokeOutcome(status, null, PixelRect.Empty)));
                        break;

                    case StrokeMessageKind.Points when _runner.IsActive:
                        Interlocked.Increment(ref _extendCalls);
                        Interlocked.Add(ref _points, points!.Length);
                        _runner.Extend(points);
                        break;

                    case StrokeMessageKind.Tick when _runner.IsActive:
                        _runner.Tick(m.Seconds);
                        break;

                    case StrokeMessageKind.End when _runner.IsActive:
                        StrokeOutcome outcome = _runner.End();
                        Volatile.Write(ref _lastStroke, _meter.Finish(mark));   // before ToUi: the UI thread may run Finished at once
                        measured = true;
                        ToUi(() => Finished?.Invoke(outcome));
                        break;

                    case StrokeMessageKind.Cancel:
                        _runner.Cancel();
                        _meter.Reset();
                        measured = true;
                        ToUi(() => Cancelled?.Invoke());
                        break;
                }

                if (!measured) _meter.Stop(mark, m.Kind == StrokeMessageKind.Points ? points?.Length ?? 0 : 0);
            }
        }
        catch (Exception ex)
        {
            lock (_gate) { if (_runner.IsActive) _runner.Cancel(); _meter.Reset(); }
            ToUi(() => Faulted?.Invoke(ex));
        }
    }

    public void Dispose()
    {
        if (Interlocked.Exchange(ref _disposed, 1) != 0) return;
        _channel.Writer.TryComplete();
        _loop.Wait(TimeSpan.FromSeconds(10));
        _runner.DabTouched -= OnDabTouched;
    }
}

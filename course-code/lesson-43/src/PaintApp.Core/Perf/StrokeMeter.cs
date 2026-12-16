using System.Diagnostics;
using System.Globalization;

namespace PaintApp.Core.Perf;

/// <summary>What the brush thread spent on ONE stroke, from mouse-down to mouse-up (lesson 42).</summary>
/// <param name="BusyMs">Sum of the time spent INSIDE brush calls (not waiting for the pen). Not the wall time of the stroke.</param>
/// <param name="AllocatedBytes">Bytes allocated by the brush thread only. The shading threads of <c>Parallel.ForEach</c> are not counted.</param>
public sealed record StrokeMetrics(int Steps, int Points, double BusyMs, double MaxStepMs, long AllocatedBytes)
{
    public string ToStatusText() => string.Create(CultureInfo.InvariantCulture,
        $"brush: {Steps} steps, {BusyMs:0.#} ms busy (worst step {MaxStepMs:0.#} ms), {AllocatedBytes / 1048576.0:0.0} MB allocated");
}

/// <summary>
/// Lesson 42: the same two counters as <see cref="PerfRunner"/> (a monotonic timestamp and the thread's allocation counter), but wrapped around the REAL strokes of the
/// running app. One instance belongs to one thread (the brush worker); it is not thread-safe. The clocks are injectable so a test can say "this step took 7 ms".
/// </summary>
public sealed class StrokeMeter(Func<long>? timestamp = null, Func<long>? allocated = null)
{
    private readonly Func<long> _timestamp = timestamp ?? Stopwatch.GetTimestamp;
    private readonly Func<long> _allocated = allocated ?? GC.GetAllocatedBytesForCurrentThread;
    private int _steps, _points;
    private double _busyMs, _maxStepMs;
    private long _bytes;

    public readonly record struct Mark(long Timestamp, long Allocated);

    public Mark Start() => new(_timestamp(), _allocated());

    /// <summary>Adds the step that began at <paramref name="mark"/>.</summary>
    public void Stop(Mark mark, int points = 0)
    {
        double ms = Stopwatch.GetElapsedTime(mark.Timestamp, _timestamp()).TotalMilliseconds;
        _steps++;
        _points += points;
        _busyMs += ms;
        _maxStepMs = Math.Max(_maxStepMs, ms);
        _bytes += Math.Max(0L, _allocated() - mark.Allocated);
    }

    /// <summary>Stops the last step, returns the totals and starts a new stroke.</summary>
    public StrokeMetrics Finish(Mark mark, int points = 0)
    {
        Stop(mark, points);
        var result = new StrokeMetrics(_steps, _points, _busyMs, _maxStepMs, _bytes);
        Reset();
        return result;
    }

    public void Reset()
    {
        _steps = _points = 0;
        _busyMs = _maxStepMs = 0;
        _bytes = 0;
    }
}

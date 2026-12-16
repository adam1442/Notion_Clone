using System.Diagnostics;

namespace PaintApp.Core.Perf;

public sealed record PerfOptions
{
    /// <summary>The fewest runs that are executed and thrown away (JIT, caches, tile pools).</summary>
    public int Warmup { get; init; } = 2;

    /// <summary>
    /// Warm-up continues until it has lasted at least this long. Why: tiered compilation (Microsoft Learn, "Compilation config settings") produces
    /// quick code first and optimised code later, in the background; the thresholds are not documented as a promise, so we do not count on them:
    /// we simply keep running for a while. In the first measurement of this lab the first scenario came out slower than the same code later;
    /// time-based warm-up made that smaller but did not remove it (the cause was not isolated: JIT, GC on 2 cores and CPU frequency are all candidates).
    /// 0 = only <see cref="Warmup"/> runs.
    /// </summary>
    public int WarmupMs { get; init; } = 250;

    /// <summary>A safety stop for <see cref="WarmupMs"/> (a case that never gets slower than a microsecond would spin 250 ms; this bounds the runs).</summary>
    public const int MaxWarmupRuns = 2000;

    /// <summary>Runs that are measured. Odd numbers give a real sample as the median.</summary>
    public int Iterations { get; init; } = 9;

    public ulong Seed { get; init; } = 1;
}

/// <param name="Time">Milliseconds per Run.</param>
/// <param name="BytesPerRun">MEDIAN of the bytes the calling thread allocated during one Run.</param>
/// <param name="MaxBytesPerRun">The largest value seen (the first measured run often grows a buffer).</param>
public sealed record PerfResult(
    string Id, string Group, string Title, long Units, string UnitName,
    PerfSummary Time, long BytesPerRun, long MaxBytesPerRun, int Gen0, int Gen1, int Gen2, long Checksum)
{
    public double MicrosecondsPerUnit => Units > 0 ? Time.Median * 1000.0 / Units : double.NaN;

    public double BytesPerUnit => Units > 0 ? (double)BytesPerRun / Units : double.NaN;
}

/// <summary>
/// Lesson 42: the in-process measuring loop. It is NOT BenchmarkDotNet and does not pretend to be (see the lesson for the comparison):
/// no separate process, no automatic warm-up tuning, no outlier removal, no CPU-frequency or power-plan control.
/// What it does give: the same code runs in tests, in the app window and in a console, with the allocation counter of
/// <see cref="GC.GetAllocatedBytesForCurrentThread"/> (Microsoft Learn: bytes allocated by THIS thread; native memory not included).
/// </summary>
public static class PerfRunner
{
    public static PerfResult Measure(PerfScenario scenario, PerfOptions? options = null, CancellationToken cancel = default)
    {
        options ??= new PerfOptions();
        if (options.Iterations < 1) throw new ArgumentOutOfRangeException(nameof(options), "Iterations must be at least 1.");
        if (options.Warmup < 0 || options.WarmupMs < 0) throw new ArgumentOutOfRangeException(nameof(options), "Warmup cannot be negative.");

        using IPerfCase perfCase = scenario.Create(options.Seed);
        long warmupStart = Stopwatch.GetTimestamp();
        for (int i = 0; i < PerfOptions.MaxWarmupRuns; i++)
        {
            bool enoughRuns = i >= options.Warmup;
            bool longEnough = Stopwatch.GetElapsedTime(warmupStart).TotalMilliseconds >= options.WarmupMs;
            if (enoughRuns && longEnough) break;
            cancel.ThrowIfCancellationRequested();
            perfCase.Run();
        }

        GC.Collect();
        GC.WaitForPendingFinalizers();
        GC.Collect();
        int gen0 = GC.CollectionCount(0), gen1 = GC.CollectionCount(1), gen2 = GC.CollectionCount(2);

        var milliseconds = new double[options.Iterations];
        var bytes = new double[options.Iterations];
        for (int i = 0; i < options.Iterations; i++)
        {
            cancel.ThrowIfCancellationRequested();
            long allocatedBefore = GC.GetAllocatedBytesForCurrentThread();
            long start = Stopwatch.GetTimestamp();
            perfCase.Run();
            TimeSpan elapsed = Stopwatch.GetElapsedTime(start);
            long allocatedAfter = GC.GetAllocatedBytesForCurrentThread();
            milliseconds[i] = elapsed.TotalMilliseconds;
            bytes[i] = allocatedAfter - allocatedBefore;
        }

        int d0 = GC.CollectionCount(0) - gen0, d1 = GC.CollectionCount(1) - gen1, d2 = GC.CollectionCount(2) - gen2;
        PerfSummary allocation = PerfStats.Summarize(bytes);
        return new PerfResult(
            scenario.Id, scenario.Group, scenario.Title, perfCase.Units, perfCase.UnitName,
            PerfStats.Summarize(milliseconds), (long)allocation.Median, (long)allocation.Max, d0, d1, d2, perfCase.Checksum());
    }

    public static IReadOnlyList<PerfResult> MeasureAll(
        IEnumerable<PerfScenario> scenarios, PerfOptions? options = null, IProgress<string>? progress = null, CancellationToken cancel = default)
    {
        PerfScenario[] list = [.. scenarios];
        var results = new List<PerfResult>(list.Length);
        for (int i = 0; i < list.Length; i++)
        {
            cancel.ThrowIfCancellationRequested();
            progress?.Report($"[{i + 1}/{list.Length}] {list[i].Id}");
            results.Add(Measure(list[i], options, cancel));
        }

        return results;
    }
}

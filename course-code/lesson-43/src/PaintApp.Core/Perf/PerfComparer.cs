namespace PaintApp.Core.Perf;

public enum TimeVerdict { NotComparable, Same, Slower, Faster }

public enum AllocVerdict { Same, More, Less }

public enum Presence { Both, MissingNow, NewNow }

/// <param name="TimeRatio">Allowed relative change of the median time (0.25 = 25 %). Timings on a shared machine are noisy: keep this generous.</param>
/// <param name="AllocRatio">Allowed relative change of bytes per run.</param>
/// <param name="AllocBytes">Allowed absolute change in bytes (so that 100 → 160 bytes is not called a 60 % regression).</param>
/// <param name="MinMs">Medians below this are treated as this value: a timer cannot tell 0.001 ms from 0.004 ms.</param>
public sealed record PerfTolerance(double TimeRatio = 0.25, double AllocRatio = 0.10, long AllocBytes = 4096, double MinMs = 0.05);

public sealed record PerfDelta(string Id, Presence Presence, TimeVerdict Time, AllocVerdict Alloc, double TimeRatio, double AllocRatio)
{
    public bool IsRegression => Presence == Presence.MissingNow || Time == TimeVerdict.Slower || Alloc == AllocVerdict.More;
}

/// <summary>
/// Lesson 42: decides "did it get worse?". OUR rules, written as code so that a test can pin each one:
///  1. time is compared only when the machine fingerprints are equal; otherwise <see cref="TimeVerdict.NotComparable"/>;
///  2. allocation is compared always (it does not depend on the CPU);
///  3. a scenario that existed and is gone is a regression only when the caller asks (<paramref name="reportMissing"/>), because a partial run is normal in the window.
/// </summary>
public static class PerfComparer
{
    public static IReadOnlyList<PerfDelta> Compare(
        PerfBaseline baseline, IReadOnlyList<PerfResult> current, MachineInfo machine, PerfTolerance? tolerance = null, bool reportMissing = false)
    {
        PerfTolerance tol = tolerance ?? new PerfTolerance();
        bool sameMachine = baseline.Machine.Fingerprint == machine.Fingerprint;
        var deltas = new List<PerfDelta>();

        foreach (BaselineEntry old in baseline.Entries)
        {
            PerfResult? now = current.FirstOrDefault(r => r.Id == old.Id);
            if (now is null)
            {
                if (reportMissing) deltas.Add(new PerfDelta(old.Id, Presence.MissingNow, TimeVerdict.NotComparable, AllocVerdict.Same, double.NaN, double.NaN));
                continue;
            }

            double before = Math.Max(old.MedianMs, tol.MinMs), after = Math.Max(now.Time.Median, tol.MinMs);
            double timeRatio = after / before;
            TimeVerdict time = !sameMachine ? TimeVerdict.NotComparable
                : timeRatio > 1.0 + tol.TimeRatio ? TimeVerdict.Slower
                : timeRatio < 1.0 / (1.0 + tol.TimeRatio) ? TimeVerdict.Faster
                : TimeVerdict.Same;

            double allocRatio = (double)now.BytesPerRun / Math.Max(1L, old.BytesPerRun);
            AllocVerdict alloc = now.BytesPerRun > old.BytesPerRun * (1.0 + tol.AllocRatio) + tol.AllocBytes ? AllocVerdict.More
                : now.BytesPerRun + tol.AllocBytes < old.BytesPerRun / (1.0 + tol.AllocRatio) ? AllocVerdict.Less
                : AllocVerdict.Same;
            deltas.Add(new PerfDelta(old.Id, Presence.Both, time, alloc, timeRatio, allocRatio));
        }

        foreach (PerfResult now in current)
        {
            if (baseline.Entries.All(e => e.Id != now.Id))
                deltas.Add(new PerfDelta(now.Id, Presence.NewNow, TimeVerdict.NotComparable, AllocVerdict.Same, double.NaN, double.NaN));
        }

        return deltas;
    }
}

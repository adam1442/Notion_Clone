namespace PaintApp.Core.Perf;

/// <summary>Five numbers that describe a list of timings. The unit (milliseconds, bytes) is the caller's.</summary>
public readonly record struct PerfSummary(int Count, double Min, double Median, double P95, double Max, double Mean);

/// <summary>
/// Lesson 42: the statistics of the performance lab. OUR design, deliberately tiny:
/// the MEDIAN is the headline number (one garbage collection or one context switch moves the mean, not the median),
/// P95 is the "bad day" number, and Min is the best the machine can do.
/// </summary>
public static class PerfStats
{
    /// <summary>Median of an ALREADY SORTED span: the middle value, or the mean of the two middle values.</summary>
    public static double Median(ReadOnlySpan<double> sorted)
    {
        if (sorted.IsEmpty) throw new ArgumentException("There are no samples.", nameof(sorted));
        int n = sorted.Length;
        return n % 2 == 1 ? sorted[n / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2.0;
    }

    /// <summary>Nearest-rank percentile of an ALREADY SORTED span: the value at rank ceil(p·n) (1-based). p in 0..1.</summary>
    public static double Percentile(ReadOnlySpan<double> sorted, double p)
    {
        if (sorted.IsEmpty) throw new ArgumentException("There are no samples.", nameof(sorted));
        if (double.IsNaN(p) || p < 0.0 || p > 1.0) throw new ArgumentOutOfRangeException(nameof(p), "p must be between 0 and 1.");
        int rank = (int)Math.Ceiling(p * sorted.Length);
        return sorted[Math.Clamp(rank - 1, 0, sorted.Length - 1)];
    }

    public static PerfSummary Summarize(IEnumerable<double> samples)
    {
        double[] sorted = [.. samples];
        if (sorted.Length == 0) throw new ArgumentException("There are no samples.", nameof(samples));
        Array.Sort(sorted);
        return new PerfSummary(sorted.Length, sorted[0], Median(sorted), Percentile(sorted, 0.95), sorted[^1], sorted.Average());
    }
}

namespace ProfilerHost.Core.Heap.Leaks;

/// <summary>Live totals of one snapshot, by (type, module): objects cannot be matched across snapshots.</summary>
public sealed record SnapshotTotals(Dictionary<(string Type, string Module), (long Count, long Bytes)> Types);

public sealed record Growth(
    string Type, string Module, long[] Counts, long[] Bytes, long GrowthCount, long GrowthBytes, bool EveryStep, string Confidence, bool IsUserType);

/// <summary>
/// Types that keep growing across snapshots (oldest first). Pure.
///
/// A candidate grows in EVERY step (a type that goes down once is noise, not a leak) and in total by at least
/// `MinGrowthCount` objects and `MinGrowthBytes` bytes, or by 1 MB (few but large objects).
/// Confidence: high = 3+ snapshots, your code, the smallest step is at least half of the largest (it follows the
/// repeated action); medium = 3+ snapshots otherwise for your code, or 2 snapshots of your code; low = everything else
/// (framework types and strings grow for many harmless reasons).
/// </summary>
public static class LeakDetector
{
    public const long DefaultMinGrowthCount = 10;
    public const long DefaultMinGrowthBytes = 4096;
    private const long LargeGrowthBytes = 1024 * 1024;

    public static List<Growth> Find(IReadOnlyList<SnapshotTotals> series, long minCount, long minBytes, string[]? userModules)
    {
        var result = new List<Growth>();
        if (series.Count < 2) return result;
        foreach (var key in series[^1].Types.Keys)
        {
            var counts = series.Select(s => s.Types.GetValueOrDefault(key).Count).ToArray();
            var bytes = series.Select(s => s.Types.GetValueOrDefault(key).Bytes).ToArray();
            var grewCount = counts[^1] - counts[0];
            var grewBytes = bytes[^1] - bytes[0];
            if (!(grewCount >= minCount && grewBytes >= minBytes) && grewBytes < LargeGrowthBytes) continue;
            var steps = new long[series.Count - 1];
            var every = true;
            for (var i = 0; i < steps.Length; i++)
            {
                var objects = counts[i + 1] - counts[i];
                steps[i] = bytes[i + 1] - bytes[i];
                every &= objects > 0 || objects == 0 && steps[i] > 0;
            }
            if (!every) continue;
            var user = HeapView.IsUser(key.Module, userModules) && !IsPlain(key.Type);
            var steady = steps.Length >= 2 && steps.Min() * 2 >= steps.Max();
            var confidence = !user ? "low" : series.Count >= 3 && steady ? "high" : "medium";
            result.Add(new Growth(key.Type, key.Module, counts, bytes, grewCount, grewBytes, every, confidence, user));
        }
        return result.OrderByDescending(g => g.IsUserType).ThenByDescending(g => g.GrowthBytes).ThenBy(g => g.Type, StringComparer.Ordinal).ToList();
    }

    private static bool IsPlain(string type) => type.StartsWith("System.", StringComparison.Ordinal);
}

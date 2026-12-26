using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Analysis.Cpu;

/// <summary>One method's time in one recording (microseconds are the unit of the cache; they are wall-clock sample time).</summary>
public sealed record MethodShare(int MethodId, MethodDto Method, long SelfUs, long InclusiveUs, long SelfSamples);

/// <summary>
/// One line of `cpu.diff`. "Before" is the recording picked as the baseline, "Now" the open one; every delta is Now − Before in
/// percentage points of that recording's own total, so recordings of different length stay comparable.
/// <c>Status</c> is "both", "onlyNow" (new in the open recording) or "onlyBefore" (gone).
/// </summary>
public sealed record DiffRow(
    string Key, MethodDto Method, string Status, double SelfPercentBefore, double SelfPercentNow, double DeltaSelfPercent,
    double SelfMsBefore, double SelfMsNow, double TotalPercentBefore, double TotalPercentNow, double DeltaTotalPercent);

/// <summary>Extra info of a `cpu.diff` answer (QueryResult.Info).</summary>
public sealed record DiffInfo(string BaselineSessionId, double BaselineTotalMs, long BaselineTotalSamples, double NowTotalMs, long NowTotalSamples);

public static class CpuDiff
{
    /// <summary>Method ids differ between recordings, so methods are joined by their readable identity and module.</summary>
    public static string KeyOf(MethodRecord m) => $"{m.Namespace}|{m.TypeName}|{m.Name}|{m.Module}";

    private static double Percent(long part, long whole) => whole <= 0 ? 0 : 100.0 * part / whole;

    private static double Ms(long us) => Math.Round(us / 1000.0, 3);

    /// <summary>Joins both recordings and sorts by the size of the self-time change (largest first), then by total change, then by key.</summary>
    public static List<DiffRow> Compute(
        IReadOnlyDictionary<string, MethodShare> before, long beforeTotalUs, IReadOnlyDictionary<string, MethodShare> now, long nowTotalUs)
    {
        var rows = new List<DiffRow>(Math.Max(before.Count, now.Count));
        foreach (var key in before.Keys.Union(now.Keys, StringComparer.Ordinal))
        {
            var hasB = before.TryGetValue(key, out var b);
            var hasN = now.TryGetValue(key, out var n);
            var selfB = hasB ? Percent(b!.SelfUs, beforeTotalUs) : 0;
            var selfN = hasN ? Percent(n!.SelfUs, nowTotalUs) : 0;
            var totB = hasB ? Percent(b!.InclusiveUs, beforeTotalUs) : 0;
            var totN = hasN ? Percent(n!.InclusiveUs, nowTotalUs) : 0;
            rows.Add(new DiffRow(
                key, (hasN ? n! : b!).Method, hasB && hasN ? "both" : hasN ? "onlyNow" : "onlyBefore",
                Math.Round(selfB, 2), Math.Round(selfN, 2), Math.Round(selfN - selfB, 2),
                hasB ? Ms(b!.SelfUs) : 0, hasN ? Ms(n!.SelfUs) : 0,
                Math.Round(totB, 2), Math.Round(totN, 2), Math.Round(totN - totB, 2)));
        }
        return rows
            .OrderByDescending(r => Math.Abs(r.DeltaSelfPercent))
            .ThenByDescending(r => Math.Abs(r.DeltaTotalPercent))
            .ThenBy(r => r.Key, StringComparer.Ordinal)
            .ToList();
    }
}

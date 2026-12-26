namespace XamlPreviewHost.Util;

/// <summary>
/// Decides when a render answer asks the editor to restart the host. A big project (or a weak PC's software renderer) can
/// sit above any fixed limit from its first picture on, so both rules look at the growth over that first render.
/// </summary>
internal sealed class MemoryGuard
{
    public const int DefaultLimitMb = 450;
    public const int DefaultMaxRenders = 150;
    /// <summary>The working-set rule needs at least this much growth over the baseline.</summary>
    public const int HeadroomMb = 200;
    /// <summary>The render-count rule needs at least this much growth (no growth = nothing to reclaim).</summary>
    public const int RecycleGrowthMb = 50;

    private int renders;
    private long? baselineMb;

    /// <summary>Collections are lazy (GcPolicy): when true, collect fully and measure again before <see cref="Check"/>.</summary>
    public bool NeedsCollect(long workingSetMb) => baselineMb is { } b && workingSetMb - b >= GcPolicy.GrowthMb;

    /// <summary>Call once after every render. Returns the restart hint, or null to keep running.</summary>
    public string? Check(long workingSetMb, int? limitMb = null, int? maxRenders = null)
    {
        renders++;
        if (workingSetMb <= 0) return null; // unknown
        long baseline = baselineMb ??= workingSetMb;

        if (workingSetMb > Math.Max(Math.Max(128, limitMb ?? DefaultLimitMb), baseline + HeadroomMb))
            return "restart: working set " + workingSetMb + " MB (" + baseline + " MB after the first render)";
        if (renders >= Math.Max(5, maxRenders ?? DefaultMaxRenders) && workingSetMb - baseline >= RecycleGrowthMb)
            return "restart: " + renders + " renders since start, working set grew to " + workingSetMb + " MB";
        return null;
    }
}

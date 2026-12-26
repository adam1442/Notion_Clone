namespace XamlPreviewHost.Util;

/// <summary>
/// When to start a (background) collection after a rendered visual tree was dropped: every few releases, or when the
/// working set grew. Picture files do not depend on it (see <see cref="ImageShadow"/>).
/// </summary>
internal sealed class GcPolicy
{
    public const int EveryReleases = 10;
    public const int GrowthMb = 150;

    private int releases;
    private long? lastMb;

    /// <param name="workingSetMb">Current working set, 0 when unknown.</param>
    public bool OnRelease(long workingSetMb)
    {
        releases++;
        if (workingSetMb > 0) lastMb ??= workingSetMb;
        if (releases < EveryReleases && !(workingSetMb > 0 && workingSetMb - lastMb >= GrowthMb)) return false;
        releases = 0;
        if (workingSetMb > 0) lastMb = workingSetMb;
        return true;
    }
}

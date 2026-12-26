namespace XamlPreviewHost.Util;

/// <summary>
/// How hard to collect after a rendered visual tree was dropped. A forced blocking gen-2 collection costs a lot on a weak
/// PC, so it is used only where it matters: a tree that opened image files must be finalized before the next render, or
/// the files stay locked and WPF's weak image cache may hand out the old picture.
/// </summary>
internal sealed class GcPolicy
{
    public enum Collect { None, Background, Blocking }

    public const int EveryReleases = 10;
    public const int GrowthMb = 150;

    private int releases;
    private long? lastMb;

    /// <param name="imageFiles">The dropped tree referenced image files on disk.</param>
    /// <param name="workingSetMb">Current working set, 0 when unknown.</param>
    public Collect OnRelease(bool imageFiles, long workingSetMb)
    {
        releases++;
        if (workingSetMb > 0) lastMb ??= workingSetMb;
        bool grown = workingSetMb > 0 && workingSetMb - lastMb >= GrowthMb;
        if (!imageFiles && !grown && releases < EveryReleases) return Collect.None;
        releases = 0;
        if (workingSetMb > 0) lastMb = workingSetMb;
        return imageFiles ? Collect.Blocking : Collect.Background;
    }
}

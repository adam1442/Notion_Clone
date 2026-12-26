using XamlPreviewHost.Rendering;
using XamlPreviewHost.Util;
using Xunit;

namespace XamlPreviewHost.Tests;

public class GcPolicyTests
{
    [Fact]
    public void CollectsOnlyEveryNthReleaseWithoutGrowth()
    {
        var p = new GcPolicy();
        for (int i = 1; i < GcPolicy.EveryReleases; i++) Assert.Equal(GcPolicy.Collect.None, p.OnRelease(false, 200));
        Assert.Equal(GcPolicy.Collect.Background, p.OnRelease(false, 200));
        Assert.Equal(GcPolicy.Collect.None, p.OnRelease(false, 200));
    }

    [Fact]
    public void GrowthTriggersABackgroundCollectOnce()
    {
        var p = new GcPolicy();
        Assert.Equal(GcPolicy.Collect.None, p.OnRelease(false, 200));
        Assert.Equal(GcPolicy.Collect.Background, p.OnRelease(false, 200 + GcPolicy.GrowthMb));
        Assert.Equal(GcPolicy.Collect.None, p.OnRelease(false, 200 + GcPolicy.GrowthMb));
    }

    [Fact]
    public void ImageFilesAreFinalizedAtOnce() => Assert.Equal(GcPolicy.Collect.Blocking, new GcPolicy().OnRelease(true, 0));

    [Theory]
    [InlineData("/p/logo.PNG", true)]
    [InlineData("/p/Theme.xaml", false)]
    public void ImageReferencesAreNoticed(string path, bool image)
    {
        PathResolver.ImageFileUsed = false;
        PathResolver.ToFileUri(path);
        Assert.Equal(image, PathResolver.ImageFileUsed);
    }

    [Fact]
    public void MemoryGuardAsksForACollectBeforeJudgingGrowth()
    {
        var m = new MemoryGuard();
        Assert.False(m.NeedsCollect(900));
        m.Check(300);
        Assert.False(m.NeedsCollect(300 + GcPolicy.GrowthMb - 1));
        Assert.True(m.NeedsCollect(300 + GcPolicy.GrowthMb));
    }
}

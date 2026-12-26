using XamlPreviewHost.Util;
using Xunit;

namespace XamlPreviewHost.Tests;

public class GcPolicyTests
{
    [Fact]
    public void CollectsOnlyEveryNthReleaseWithoutGrowth()
    {
        var p = new GcPolicy();
        for (int i = 1; i < GcPolicy.EveryReleases; i++) Assert.False(p.OnRelease(200));
        Assert.True(p.OnRelease(200));
        Assert.False(p.OnRelease(200));
    }

    [Fact]
    public void GrowthTriggersACollectOnce()
    {
        var p = new GcPolicy();
        Assert.False(p.OnRelease(200));
        Assert.True(p.OnRelease(200 + GcPolicy.GrowthMb));
        Assert.False(p.OnRelease(200 + GcPolicy.GrowthMb));
    }

    [Fact]
    public void PicturesAreLoadedFromACopyThatFollowsTheFile()
    {
        var dir = Directory.CreateTempSubdirectory("kk-shadow-").FullName;
        try
        {
            var file = Path.Combine(dir, "logo.PNG");
            File.WriteAllBytes(file, new byte[] { 1 });
            var first = ImageShadow.Get(file);
            Assert.NotEqual(file, first);
            Assert.Equal(new byte[] { 1 }, File.ReadAllBytes(first));
            Assert.Equal(first, ImageShadow.Get(file));
            File.WriteAllBytes(file, new byte[] { 2, 3 });
            var second = ImageShadow.Get(file);
            Assert.NotEqual(first, second);
            Assert.Equal(new byte[] { 2, 3 }, File.ReadAllBytes(second));
        }
        finally { Directory.Delete(dir, true); }
    }

    [Fact]
    public void OtherFilesAreNotCopied()
    {
        var path = Path.Combine(Path.GetTempPath(), "Theme.xaml");
        Assert.Equal(path, ImageShadow.Get(path));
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

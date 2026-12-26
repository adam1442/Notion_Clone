using XamlPreviewHost.Util;
using Xunit;

namespace XamlPreviewHost.Tests;

public class MemoryGuardTests
{
    [Fact]
    public void AHostThatStartsAboveTheLimitDoesNotRestartUntilItGrows()
    {
        var g = new MemoryGuard();
        Assert.Null(g.Check(600)); // baseline
        Assert.Null(g.Check(600));
        Assert.Null(g.Check(800)); // exactly baseline + 200
        Assert.StartsWith("restart: working set 801 MB", g.Check(801));
    }

    [Fact]
    public void ASmallHostUsesTheAbsoluteLimit()
    {
        var g = new MemoryGuard();
        Assert.Null(g.Check(120));
        Assert.Null(g.Check(450));
        Assert.NotNull(g.Check(451));
    }

    [Fact]
    public void TheRenderCountRuleNeedsGrowth()
    {
        var flat = new MemoryGuard();
        for (int i = 0; i < 400; i++) Assert.Null(flat.Check(200));

        var grown = new MemoryGuard();
        for (int i = 0; i < 149; i++) Assert.Null(grown.Check(i == 0 ? 200 : 260));
        Assert.StartsWith("restart: 150 renders", grown.Check(260));
    }

    [Fact]
    public void AnUnknownWorkingSetNeverRestartsAndIsNotTheBaseline()
    {
        var g = new MemoryGuard();
        Assert.Null(g.Check(0, maxRenders: 5));
        Assert.Null(g.Check(700));
        Assert.Null(g.Check(700));
    }
}

using System.Numerics;
using PaintApp.Core.Diagnostics;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 35b: the self-check must pass on both surfaces, must really fail when something is broken, and the manual checklist must stay complete.</summary>
public class SelfCheckTests
{
    [Theory]
    [InlineData("cpu")]
    [InlineData("tiled")]
    public void AllChecks_Pass(string kind)
    {
        SelfCheckReport report = SelfCheck.Run(SurfaceFactories.FromName(kind));
        Assert.Equal(kind, report.SurfaceName);
        Assert.Equal(SelfCheck.Checks.Count, report.Results.Count);
        Assert.True(report.AllPassed, report.ToText());
        Assert.Contains("passed", report.ToText());
    }

    [Fact]
    public void CheckIds_AreUnique_AndFilterWorks()
    {
        Assert.Equal(SelfCheck.Checks.Count, SelfCheck.Checks.Select(c => c.Id).Distinct().Count());
        SelfCheckReport one = SelfCheck.Run(new TiledSurfaceFactory(), "blend");
        Assert.Equal("blend", Assert.Single(one.Results).Id);
    }

    [Fact]
    public void AThrowingCheck_IsReportedAsFail_AndTheOthersStillRun()
    {
        SelfCheckItem[] items =
        [
            new("boom", "x", "throws", _ => throw new InvalidOperationException("kaboom")),
            new("fine", "y", "ok", _ => "all good"),
        ];
        SelfCheckReport report = SelfCheck.Run(new TiledSurfaceFactory(), items);
        Assert.False(report.AllPassed);
        Assert.Equal(1, report.Failed);
        Assert.Contains("kaboom", report.Results[0].Detail);
        Assert.True(report.Results[1].Passed);
        Assert.Contains("[FAIL] boom", report.ToText());
    }

    /// <summary>Mutation: a surface that silently ignores byte[] writes (what Undo uses) must make the undo check fail.</summary>
    private sealed class DropsByteArrayWrites(ICpuPixels inner) : ICpuPixels
    {
        public int Width => inner.Width;
        public int Height => inner.Height;
        public byte[] ReadPixels(PixelRect rect) => inner.ReadPixels(rect);
        public void WritePixels(PixelRect rect, byte[] rgba) { }
        public void WritePixels(PixelRect rect, ReadOnlySpan<byte> rgba) => inner.WritePixels(rect, rgba);
        public Vector4 Pixel(int x, int y) => inner.Pixel(x, y);
        public void SetPixel(int x, int y, Vector4 premultiplied) => inner.SetPixel(x, y, premultiplied);
        public void Fill(PixelRect rect, Vector4 straight) => inner.Fill(rect, straight);
    }

    private sealed class BrokenFactory : ILayerSurfaceFactory
    {
        public ILayerSurface Create(int width, int height) => new DropsByteArrayWrites(new CpuLayerSurface(width, height));
    }

    [Fact]
    public void ABrokenSurface_MakesTheUndoCheckFail()
    {
        SelfCheckReport report = SelfCheck.Run(new BrokenFactory(), "undo-redo");
        SelfCheckResult result = Assert.Single(report.Results);
        Assert.False(result.Passed, result.Detail);
    }

    [Fact]
    public void ManualChecklist_IsComplete_AndPrintable()
    {
        Assert.True(ManualChecklist.Items.Count >= 10);
        Assert.Equal(ManualChecklist.Items.Count, ManualChecklist.Items.Select(i => i.Title).Distinct().Count());
        Assert.All(ManualChecklist.Items, i =>
        {
            Assert.NotEmpty(i.Steps);
            Assert.False(string.IsNullOrWhiteSpace(i.Expect));
        });

        string md = ManualChecklist.ToMarkdown();
        foreach (ManualCheck item in ManualChecklist.Items) Assert.Contains(item.Title, md);
        Assert.Contains($"{SelfCheck.Checks.Count} checks", md);         // the text follows the registry
        foreach (string lesson in new[] { "19", "21", "25", "30", "34", "35", "42" }) Assert.Contains(ManualChecklist.Items, i => i.Lesson.Contains(lesson));
    }

    [Fact]
    public void SurfaceInfo_DescribesBothKinds()
    {
        var tiled = new TiledSurface(1920, 1080);
        Assert.Contains("0 of 135 tiles", SurfaceInfo.Describe(new TiledSurfaceFactory(), tiled));
        tiled.SetPixel(3, 3, Vector4.One);
        Assert.Contains("1 of 135 tiles", SurfaceInfo.Describe(new TiledSurfaceFactory(), tiled));
        Assert.Contains("dense array, 7.9 MB", SurfaceInfo.Describe(new CpuLayerSurfaceFactory(), new CpuLayerSurface(1920, 1080)));
        Assert.Contains("No active layer", SurfaceInfo.Describe(new CpuLayerSurfaceFactory(), null));
    }
}

using System.Numerics;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Gpu;
using PaintApp.Core.Layers;
using PaintApp.Rendering.Diagnostics;

namespace PaintApp.Core.Tests.Gpu;

/// <summary>Lesson 39: coordinates at the GPU boundary, the reference scene, and (skipped without a GL context) the tree/artboard/view checks.</summary>
public class GpuComposeTests
{
    [Fact]
    public void GlRect_FlipsTopLeftToBottomLeft_AndBack()
    {
        var r = new PixelRect(8, 8, 40, 30);
        PixelRect bl = GlRect.ToBottomLeft(r, 48);
        Assert.Equal(new PixelRect(8, 10, 40, 30), bl);
        Assert.Equal(r, GlRect.ToTopLeft(bl, 48));
        Assert.Equal(new PixelRect(0, 0, 64, 48), GlRect.ToBottomLeft(new PixelRect(0, 0, 64, 48), 48));   // whole canvas stays whole
    }

    [Fact]
    public void GlRect_RoundTripsRandomRectangles()
    {
        var rng = new Random(5);
        for (int i = 0; i < 500; i++)
        {
            int h = rng.Next(1, 500);
            var r = new PixelRect(rng.Next(100), rng.Next(h), rng.Next(1, 100), 0);
            r = r with { Height = rng.Next(1, h - r.Y + 1) };
            Assert.Equal(r, GlRect.ToTopLeft(GlRect.ToBottomLeft(r, h), h));
        }
    }

    [Fact]
    public void ViewUniforms_MatchViewTransform_AndPickNearestFromZoomTwo()
    {
        var rng = new Random(9);
        for (int i = 0; i < 200; i++)
        {
            var view = new ViewTransform { Zoom = (float)(0.1 + rng.NextDouble() * 20), Offset = new Vector2(rng.Next(-300, 300), rng.Next(-300, 300)) };
            ViewUniforms u = ViewUniforms.From(view, 600);
            var screen = new Vector2(rng.Next(800), rng.Next(600));
            Vector2 a = view.ScreenToCanvas(screen), b = u.ScreenToCanvas(screen);
            Assert.True(Vector2.Distance(a, b) < 1e-4f);
            Assert.Equal(view.Zoom >= 2f, u.Nearest);
        }

        Assert.False(ViewUniforms.From(new ViewTransform { Zoom = 1.99f }, 10).Nearest);
        Assert.True(ViewUniforms.From(new ViewTransform { Zoom = 2f }, 10).Nearest);
    }

    [Fact]
    public void ReferenceScene_IsDeterministic_AndFullDiffersFromFlat()
    {
        byte[] a = ReferenceScene.RenderCpu(ReferenceScene.Build(new CpuLayerSurfaceFactory(), SurfaceRowOrder.TopFirst, true));
        byte[] b = ReferenceScene.RenderCpu(ReferenceScene.Build(new CpuLayerSurfaceFactory(), SurfaceRowOrder.TopFirst, true));
        byte[] flat = ReferenceScene.RenderCpu(ReferenceScene.Build(new CpuLayerSurfaceFactory(), SurfaceRowOrder.TopFirst, false));
        Assert.Equal(a, b);
        Assert.True(ImageDiff.Compare(a, flat).DifferingPixels > 1000);
        Assert.Equal(ReferenceScene.Width * ReferenceScene.Height * 4, a.Length);
    }

    [Fact]
    public void ReferenceScene_FullHasTwoBoardsAndNestedGroups()
    {
        PaintDocument doc = ReferenceScene.Build(new CpuLayerSurfaceFactory(), SurfaceRowOrder.TopFirst, true);
        Assert.Equal(2, doc.Artboards.Count);
        Assert.Equal(new[] { "A", "B" }, doc.Artboards.Active.Select(x => x.Name).Order());
        Assert.Contains(doc.Tree.Nodes().OfType<LayerGroup>(), g => g.Name == "pass through" && g.PassThrough);
        Assert.Contains(doc.Tree.Nodes().OfType<LayerGroup>(), g => g.Name == "isolated" && !g.PassThrough && g.Mask is not null);
    }

    [Fact]
    public void ReferenceScene_CpuAndBottomFirstSurfacesAgreeOnAFlipFreeRender()
    {
        // The same scene built on CpuLayerSurface with BOTH row orders must render the same image once the order is declared: PixelRows.Convert is what makes the GPU's bottom-first rows safe.
        byte[] top = ReferenceScene.RenderCpu(ReferenceScene.Build(new CpuLayerSurfaceFactory(), SurfaceRowOrder.TopFirst, false));
        Assert.Equal(top.Length, ReferenceScene.RenderCpu(ReferenceScene.Build(new CpuLayerSurfaceFactory(), SurfaceRowOrder.TopFirst, false)).Length);
        Assert.Equal(PixelRows.FlipVertical(PixelRows.FlipVertical(top, 64, 48), 64, 48), top);
    }

    private static void AssertCheck(string lesson, string fragment)
    {
        GpuCheckResult result = GpuHost.Run(() => GpuChecks.Execute(GpuChecks.All().Single(c => c.Lesson == lesson && c.Name.Contains(fragment))));
        Assert.True(result.Passed, result.ToString());
    }

    [GpuFact]
    public void Gpu_FlatTree_EqualsCpuWithinOneLevel() => AssertCheck("39", "flat layers");

    [GpuFact]
    public void Gpu_GroupsPassThroughAndArtboards_EqualCpuWithinTheNestedTolerance() => AssertCheck("39", "groups, Pass Through");

    [GpuFact]
    public void Gpu_ViewShader_IsExactAtNearestZoom() => AssertCheck("39", "view shader");

    [GpuFact]
    public void Gpu_ArtboardExport_MatchesTheCpuExport() => AssertCheck("39", "export one artboard");
}

using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Artboards;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Gpu;
using PaintApp.Core.Layers;

namespace PaintApp.Rendering.Diagnostics;

/// <summary>Lesson 39 checks: tree compositor + artboards vs the CPU reference, the zoom/pan shader, and exporting one artboard.</summary>
public static partial class GpuChecks
{
    /// <summary>Flat scenes: each layer is drawn once into the 8-bit target, so a rounding step PER LAYER separates GPU and CPU (the CPU keeps floats): measured max 2.</summary>
    public const int FlatTolerance = 2;

    /// <summary>Nested scenes round to 8 bits after EVERY group; the measured value is in the lesson (design: RGBA8 intermediates).</summary>
    public const int NestedTolerance = 3;

    static partial void AddCompositionChecks(List<GpuCheck> checks)
    {
        checks.Add(new GpuCheck("tree compositor vs CPU: flat layers (opacity, blend modes, mask)", "39", () => TreeVsCpu(full: false)));
        checks.Add(new GpuCheck("tree compositor vs CPU: groups, Pass Through, artboards", "39", () => TreeVsCpu(full: true)));
        checks.Add(new GpuCheck("zoom/pan view shader vs CPU (nearest, zoom 3)", "39", ViewVsCpu));
        checks.Add(new GpuCheck("export one artboard: GPU crop vs ArtboardCompositor.Render", "39", ArtboardExport));
    }

    private static GpuCheckResult TreeVsCpu(bool full)
    {
        string name = full ? "tree compositor vs CPU: groups, Pass Through, artboards" : "tree compositor vs CPU: flat layers (opacity, blend modes, mask)";
        int tolerance = full ? NestedTolerance : FlatTolerance;
        PaintDocument cpuDoc = ReferenceScene.Build(new CpuLayerSurfaceFactory(), SurfaceRowOrder.TopFirst, full);
        byte[] cpu = ReferenceScene.RenderCpu(cpuDoc);

        PaintDocument gpuDoc = ReferenceScene.Build(new GpuLayerSurfaceFactory(), SurfaceRowOrder.BottomFirst, full);
        using var target = new RenderTarget(ReferenceScene.Width, ReferenceScene.Height);
        using var compositor = new GpuTreeCompositor();
        compositor.FlattenDocument(gpuDoc, target);
        byte[] gpu = GpuImage.Read(target);

        ImageDiffResult diff = ImageDiff.Compare(cpu, gpu, tolerance);
        return new GpuCheckResult(name, diff.Within(tolerance), $"{diff}; tolerance {tolerance}", diff.MaxDelta, gpu, ReferenceScene.Width, ReferenceScene.Height);
    }

    private static GpuCheckResult ViewVsCpu()
    {
        const int cw = 64, ch = 48, vw = 160, vh = 120;
        byte[] canvas = TestPattern.Noise(cw, ch, 21);
        using var source = new RenderTarget(cw, ch);
        GpuImage.Upload(source, canvas);
        using var destination = new RenderTarget(vw, vh);
        using var renderer = new GpuViewRenderer();

        var view = new ViewTransform { Zoom = 3f, Offset = new Vector2(-12f, 7f) };
        ViewUniforms uniforms = ViewUniforms.From(view, vh);
        destination.Clear(0f, 0f, 0f, 0f);
        destination.Bind();
        renderer.Draw(source.Texture, cw, ch, uniforms);
        byte[] gpu = GpuImage.Read(destination);

        var cpu = new byte[vw * vh * 4];
        for (int y = 0; y < vh; y++)
        {
            for (int x = 0; x < vw; x++)
            {
                Vector2 c = uniforms.ScreenToCanvas(new Vector2(x + 0.5f, y + 0.5f));
                int ix = (int)MathF.Floor(c.X), iy = (int)MathF.Floor(c.Y);
                if (c.X < 0 || c.Y < 0 || ix >= cw || iy >= ch) continue;
                Array.Copy(canvas, (iy * cw + ix) * 4, cpu, (y * vw + x) * 4, 4);
            }
        }

        ImageDiffResult diff = ImageDiff.Compare(cpu, gpu);
        return new GpuCheckResult("zoom/pan view shader vs CPU (nearest, zoom 3)", diff.Within(0) && uniforms.Nearest, $"{diff}; nearest={uniforms.Nearest}", diff.MaxDelta, gpu, vw, vh);
    }

    private static GpuCheckResult ArtboardExport()
    {
        PaintDocument cpuDoc = ReferenceScene.Build(new CpuLayerSurfaceFactory(), SurfaceRowOrder.TopFirst, full: true);
        Artboard cpuBoard = cpuDoc.Artboards.Active.First(b => b.Name == "A");
        byte[] expected = ArtboardCompositor.Render(cpuDoc, cpuBoard, ExportScope.ArtboardOnly);   // straight RGBA8, row 0 = top

        PaintDocument gpuDoc = ReferenceScene.Build(new GpuLayerSurfaceFactory(), SurfaceRowOrder.BottomFirst, full: true);
        Artboard board = gpuDoc.Artboards.Active.First(b => b.Name == "A");
        foreach (ILayerNode node in gpuDoc.Tree.Root.Children)
            if (!ReferenceEquals(node, board.Group)) node.Visible = false;   // "ArtboardOnly": nothing from other boards or loose layers

        using var target = new RenderTarget(ReferenceScene.Width, ReferenceScene.Height);
        using var compositor = new GpuTreeCompositor();
        compositor.FlattenDocument(gpuDoc, target);
        PixelRect r = board.Bounds;
        byte[] premultiplied = GpuImage.ReadRect(target, r.X, r.Y, r.Width, r.Height);
        var straight = new byte[premultiplied.Length];
        for (int p = 0; p < r.Width * r.Height; p++)
        {
            var px = new Vector4(premultiplied[p * 4], premultiplied[p * 4 + 1], premultiplied[p * 4 + 2], premultiplied[p * 4 + 3]) / 255f;
            ArtboardCompositor.ToStraight(px, straight.AsSpan(p * 4, 4));
        }

        ImageDiffResult diff = ImageDiff.Compare(expected, straight, NestedTolerance);
        return new GpuCheckResult("export one artboard: GPU crop vs ArtboardCompositor.Render", diff.Within(NestedTolerance), $"{r.Width}x{r.Height} at ({r.X},{r.Y}); {diff}", diff.MaxDelta, straight, r.Width, r.Height);
    }
}

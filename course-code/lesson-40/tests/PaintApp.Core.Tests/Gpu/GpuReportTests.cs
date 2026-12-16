using System.Text;
using PaintApp.Core.Export;
using PaintApp.Core.Gpu;
using PaintApp.Rendering.Diagnostics;

namespace PaintApp.Core.Tests.Gpu;

/// <summary>
/// Not an assertion test: when PAINTAPP_GPU_REPORT (a file) and/or PAINTAPP_FIGURES_DIR (a folder) are set, it runs EVERY GPU check once and writes the text
/// report and one PNG per check that produced an image. It is how the numbers and figures of lessons 38-40 were made (Mesa llvmpipe, a software rasterizer).
/// Without those variables it only checks that the check list is complete and names are unique.
/// </summary>
public class GpuReportTests
{
    [Fact]
    public void EveryCheckHasAUniqueNameAndALesson()
    {
        IReadOnlyList<GpuCheck> all = GpuChecks.All();
        Assert.Equal(all.Count, all.Select(c => c.Name).Distinct().Count());
        Assert.All(all, c => Assert.Contains(c.Lesson, new[] { "38", "39", "40" }));
        Assert.Equal(12, all.Count);   // 4 (lesson 38) + 4 (lesson 39) + 4 (lesson 40)
    }

    [GpuFact]
    public void WriteReportAndFigures_WhenAskedTo()
    {
        string? report = Environment.GetEnvironmentVariable("PAINTAPP_GPU_REPORT");
        string? figures = Environment.GetEnvironmentVariable("PAINTAPP_FIGURES_DIR");
        IReadOnlyList<GpuCheckResult> results = GpuHost.Run(() => GpuChecks.RunAll());
        Assert.NotEmpty(results);
        if (report is not null)
        {
            var sb = new StringBuilder($"GL: {GpuHost.Description}\n");
            foreach (GpuCheckResult r in results) sb.AppendLine(r.ToString());
            File.WriteAllText(report, sb.ToString());
        }

        if (figures is null) return;
        Directory.CreateDirectory(figures);
        int n = 0;
        foreach (GpuCheckResult r in results.Where(x => x.Image is not null))
            File.WriteAllBytes(Path.Combine(figures, $"gpu-{++n:00}.png"), PngEncoder.Encode(r.ImageWidth, r.ImageHeight, r.Image!));
    }
}

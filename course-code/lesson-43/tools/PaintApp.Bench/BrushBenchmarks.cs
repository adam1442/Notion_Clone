using BenchmarkDotNet.Attributes;
using PaintApp.Core.Perf;

namespace PaintApp.Bench;

/// <summary>
/// Lesson 42: the same scenarios as the in-process lab, measured by BenchmarkDotNet (statistics, outlier detection, <c>[MemoryDiagnoser]</c>).
/// The scenario code is shared: a benchmark here is "build the case in GlobalSetup, call Run".
/// Run: dotnet run -c Release --project tools/PaintApp.Bench -- bdn --filter "*Brush*"
/// </summary>
[MemoryDiagnoser]
public class BrushBenchmarks
{
    private IPerfCase? _case;

    public static IEnumerable<string> Ids => PerfCatalog.All.Where(s => s.Group == "brush").Select(s => s.Id);

    [ParamsSource(nameof(Ids))]
    public string Scenario { get; set; } = "brush.baseline";

    [GlobalSetup]
    public void Setup() => _case = PerfCatalog.Find(Scenario).Create(1);

    [GlobalCleanup]
    public void Cleanup() => _case?.Dispose();

    [Benchmark]
    public void Stroke() => _case!.Run();
}

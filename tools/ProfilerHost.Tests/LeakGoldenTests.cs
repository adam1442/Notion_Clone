using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Protocol;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>
/// golden/heap-leak.*.json: real answers for a hand-made static event leak; the vitest reads the same files.
/// Regenerate: KK_WRITE_GOLDEN=1 dotnet test tools/ProfilerHost.Tests --filter LeakGoldenTests
/// </summary>
public sealed class LeakGoldenTests
{
    [Fact]
    public void Leak_answers_match_the_golden_files()
    {
        var dir = Directory.CreateTempSubdirectory("kk-leak-golden-").FullName;
        try
        {
            var views = new[] { 10, 20, 30 }.ToDictionary(n => "s" + n, n => FakeHeap.StaticEvent(n).Open(dir, "s" + n));
            var last = views["s30"];
            var type = last.TypeIdOf("App.Subscriber", "App");
            last.Dominators();
            var answers = new Dictionary<string, object>
            {
                ["paths"] = last.Paths(new HeapParams { TypeId = type }),
                ["dominators"] = last.DominatorRows(new HeapParams()),
                ["retained"] = last.RetainedByType(new HeapParams()),
                ["top"] = last.TopRetained(new HeapParams { Limit = 3 }),
                ["candidates"] = SnapshotService.LeakCandidates(new HeapParams { Ids = [.. views.Keys] }, id => views[id!]),
                ["findings"] = last.Findings(null, new HeapParams()),
            };
            foreach (var view in views.Values) view.Dispose();

            var write = Environment.GetEnvironmentVariable("KK_WRITE_GOLDEN") == "1";
            foreach (var (name, answer) in answers)
            {
                var file = $"heap-leak.{name}.json";
                var actual = JsonSerializer.Serialize(answer, answer.GetType(), Json.Options);
                if (write) File.WriteAllText(Path.Combine(Source(), "golden", file), actual + "\n");
                var expected = File.ReadAllText(Path.Combine(write ? Source() : AppContext.BaseDirectory, "golden", file));
                Assert.True(JsonNode.DeepEquals(JsonNode.Parse(expected), JsonNode.Parse(actual)), $"{file}: {actual}");
            }
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    private static string Source([CallerFilePath] string path = "") => Path.GetDirectoryName(path)!;
}

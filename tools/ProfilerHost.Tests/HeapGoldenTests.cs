using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Protocol;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>
/// golden/heap-view.*.json: real answers for a hand-made heap; the vitest reads the same files.
/// Regenerate: KK_WRITE_GOLDEN=1 dotnet test tools/ProfilerHost.Tests --filter HeapGoldenTests
/// </summary>
public sealed class HeapGoldenTests
{
    [Fact]
    public void Heap_answers_match_the_golden_files()
    {
        var dir = Directory.CreateTempSubdirectory("kk-heap-golden-").FullName;
        try
        {
            var views = new[] { 3, 5, 9 }.Select((items, i) =>
            {
                var path = Path.Combine(dir, $"{i}.kheap");
                SnapshotBuilder.Build(SyntheticCapture.Small(items), path, new BuildOptions(), null, CancellationToken.None);
                return new HeapView(path);
            }).ToArray();
            var info = new SnapshotInfo
            {
                SnapshotId = "snap-20260101-100000000-abcd", Name = "Before", TakenUtc = "2026-01-01T10:00:00.0000000Z", Pid = 4242,
                ProcessName = "App", RuntimeVersion = "10.0.0", Arch = "x64", Source = "dump", CollectFirst = true, Collected = true,
                CollectMs = 1.25, PauseMs = 1.5, ObjectCount = 7, EdgeCount = 6, TypeCount = 3, RootCount = 1, TotalBytes = 268,
                ReachableBytes = 236, GarbageObjects = 1, GarbageBytes = 32, BytesByGeneration = [0, 0, 268, 0, 0, 0, 0],
                FileBytes = 2048, HostVersion = ProtocolInfo.HostVersion,
            };
            var item = "0x" + SyntheticCapture.AddressOf(1).ToString("x");
            var answers = new Dictionary<string, object>
            {
                ["snapshot"] = new SnapshotResult(info),
                ["summary"] = views[0].Summary(info, new HeapParams()),
                ["types"] = views[0].Types(new HeapParams()),
                ["instances"] = views[0].Instances(new HeapParams { TypeId = 1 }),
                ["object"] = views[0].Object(new HeapParams { Address = item }),
                ["diff"] = HeapView.Diff(views[0], views[1], new HeapParams()),
                ["trend"] = HeapView.Trend(views.Select(v => v.TypeTotals(false)).ToList(), false, new HeapParams()),
            };
            foreach (var view in views) view.Dispose();

            foreach (var (name, answer) in answers)
            {
                var file = $"heap-view.{name}.json";
                var actual = JsonSerializer.Serialize(answer, answer.GetType(), Json.Options);
                if (Environment.GetEnvironmentVariable("KK_WRITE_GOLDEN") == "1")
                    File.WriteAllText(Path.Combine(Source(), "golden", file), actual + "\n");
                var expected = File.ReadAllText(Path.Combine(Environment.GetEnvironmentVariable("KK_WRITE_GOLDEN") == "1" ? Source() : AppContext.BaseDirectory, "golden", file));
                Assert.True(JsonNode.DeepEquals(JsonNode.Parse(expected), JsonNode.Parse(actual)), $"{file}: {actual}");
            }
        }
        finally { Directory.Delete(dir, recursive: true); }
    }

    private static string Source([CallerFilePath] string path = "") => Path.GetDirectoryName(path)!;
}

using System.Diagnostics;
using System.Text.RegularExpressions;
using ProfilerHost.Core;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Insights;
using Xunit;
using Xunit.Abstractions;

namespace ProfilerHost.Tests;

/// <summary>
/// End to end on a realistic app: templates/profiler-playground (WPF, Windows only). CI builds it and sets KK_PLAYGROUND_DLL.
/// The expected finding of each scenario is read from Scenarios/README.md, so the text and the test cannot drift.
/// </summary>
public sealed class PlaygroundAcceptanceTests(ITestOutputHelper output)
{
    private static string Readme() => File.ReadAllText(Path.Combine(Fixtures.Tools, "..", "templates", "profiler-playground", "Scenarios", "README.md"));

    public static IReadOnlyList<(string Id, string[] Rules, bool Snapshot)> Table() =>
        [.. Regex.Matches(Readme(), @"^\| `([a-z-]+)` \|[^|]*\|([^|]*)\|[^|]*\|([^|]*)\|", RegexOptions.Multiline)
            .Select(m => (m.Groups[1].Value,
                Regex.Matches(m.Groups[2].Value, "`([^`]+)`").Select(x => x.Groups[1].Value).ToArray(),
                m.Groups[3].Value.Contains("snapshot")))];

    /// <summary>Every scenario as planted, and every planted one again with its Fix switched on.</summary>
    public static IEnumerable<object[]> Cases() =>
        Table().SelectMany(r => r.Rules.Length == 0 ? [new object[] { r.Id, false }] : new[] { new object[] { r.Id, false }, [r.Id, true] });

    [Fact]
    public void The_readme_lists_every_scenario() => Assert.Equal(7, Table().Count);

    [SkippableTheory]
    [MemberData(nameof(Cases))]
    public async Task Scenario_produces_its_expected_finding(string id, bool fix)
    {
        var dll = Environment.GetEnvironmentVariable("KK_PLAYGROUND_DLL");
        Skip.If(string.IsNullOrEmpty(dll), "Set KK_PLAYGROUND_DLL to a built ProfilerPlayground.dll (Windows).");
        var (_, rules, snapshot) = Table().Single(r => r.Id == id);

        var info = new ProcessStartInfo(LaunchedTarget.DotnetPath()) { UseShellExecute = false, RedirectStandardOutput = true };
        foreach (var a in new[] { dll!, "--auto", id, "--delay", "4", "--hold", "90" }) info.ArgumentList.Add(a);
        if (fix) info.ArgumentList.Add("--fix");
        using var app = Process.Start(info)!;
        try
        {
            Assert.Equal("READY", await app.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(60)));
            await using var bench = new Bench();
            var session = await bench.RunAsync(bench.Attach(app.Id, Bench.Settings("full", 16)));

            var gate = new HeavyWorkGate();
            using var cpu = new CpuService(gate, (_, _) => Task.CompletedTask, new HostLog());
            using var heap = new SnapshotService(gate, (_, _) => Task.CompletedTask, new HostLog());
            string? snapshotId = null;
            if (snapshot)
            {
                Assert.Equal("DONE", await app.StandardOutput.ReadLineAsync().WaitAsync(TimeSpan.FromSeconds(60)));
                snapshotId = (await heap.TakeAsync(new SnapshotTakeParams
                {
                    Pid = app.Id, SessionsDir = bench.Dir, WorkspaceKey = "ws", SessionId = session.SessionId, Force = true,
                }, 0, CancellationToken.None)).Snapshot.SnapshotId;
            }

            var query = new InsightsParams
            {
                SessionId = session.SessionId, SessionsDir = bench.Dir, WorkspaceKey = "ws", Level = "advanced",
                SnapshotId = snapshotId, UserModules = ["ProfilerPlayground"],
            };
            var input = await cpu.BuildInsightInputAsync(query, 0, CancellationToken.None);
            await InsightInputBuilder.AddSnapshotAsync(input, heap, query, 0, CancellationToken.None);
            var result = InsightEngine.Run(input, query.Level, query.Suppressed);
            var found = result.Findings.Select(f => $"{f.RuleId} [{f.Severity}]").ToArray();
            output.WriteLine($"{id}{(fix ? " (fixed)" : "")}: {string.Join(", ", found)}");

            if (fix)
                Assert.False(result.Findings.Any(f => rules.Contains(f.RuleId)), $"{id} (fixed) still reports: {string.Join(", ", found)}");
            else if (rules.Length == 0)
                Assert.DoesNotContain(result.Findings, f => f.Severity == Severity.Critical);
            else
                Assert.True(result.Findings.Any(f => rules.Contains(f.RuleId)),
                    $"{id}: expected {string.Join(" or ", rules)}, got: {string.Join(", ", found)}; not evaluated: {string.Join(", ", result.NotEvaluated.Select(n => n.RuleId + " (" + n.Reason + ")"))}");
        }
        finally
        {
            if (!app.HasExited) app.Kill(entireProcessTree: true);
        }
    }
}

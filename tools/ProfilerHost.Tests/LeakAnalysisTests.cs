using System.Diagnostics;
using ProfilerHost.Core;
using ProfilerHost.Core.Capture;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Store;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>Paths, retained sizes, leak candidates and rules on live fixtures with known answers.</summary>
public sealed class LeakAnalysisTests(Measurements measured) : IDisposable, IClassFixture<Measurements>
{
    private readonly string _dir = Directory.CreateTempSubdirectory("kk-leak-").FullName;
    private readonly List<string> _progress = [];

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private SnapshotService Service() => new(new HeavyWorkGate(), (name, data) =>
    {
        if (name == "heap.progress" && data is HeapProgressData p) lock (_progress) _progress.Add(p.Phase);
        return Task.CompletedTask;
    }, new HostLog());

    private async Task<string> Take(SnapshotService service, RunningFixture fixture) =>
        (await service.TakeAsync(new SnapshotTakeParams
        {
            Pid = fixture.Process.Id, SessionsDir = _dir, WorkspaceKey = "ws", CollectFirst = true, Force = true,
        }, 1, default)).Snapshot.SnapshotId;

    private HeapParams About(string id) => new() { SessionsDir = _dir, WorkspaceKey = "ws", SnapshotId = id };

    private static async Task<T> Query<T>(SnapshotService service, string type, HeapParams p) => (T)await service.QueryAsync(type, p, default);

    private async Task<T> Timed<T>(SnapshotService service, string type, HeapParams p)
    {
        var clock = Stopwatch.StartNew();
        var result = await Query<T>(service, type, p);
        measured.Add($"{type}: {clock.ElapsedMilliseconds} ms (test process working set {Process.GetCurrentProcess().WorkingSet64 >> 20} MB)");
        return result;
    }

    private async Task<HeapTypeRow> Type(SnapshotService service, string id, string name) =>
        (await Query<HeapTypesResult>(service, "heap.types", About(id) with { Filter = name, Limit = 500 })).Rows.Single(r => r.Type == name);

    [SkippableTheory]
    [InlineData("net8.0")]
    [InlineData("net10.0")]
    public async Task A_static_event_leak_is_explained_from_the_event_to_the_subscriber(string tfm)
    {
        Skip.IfNot(Fixtures.HasRuntime(int.Parse(tfm[3..^2])), tfm + " is not installed");
        await using var fixture = await RunningFixture.StartAsync("StaticEventLeak", tfm, "--hold", "120");
        await fixture.WaitForLineAsync("DONE ");
        using var service = Service();
        var id = await Take(service, fixture);
        var type = await Type(service, id, "Subscriber");

        var paths = await Timed<HeapPathsResult>(service, "heap.paths", About(id) with { TypeId = type.TypeId });
        Assert.Equal((500, 0), (paths.Instances, paths.Unreached));
        var group = paths.Groups[0];
        Assert.True(group.Count >= 495, group.Signature);
        Assert.Equal("static", group.RootKind);
        Assert.Equal("Publisher.Changed", group.Root);
        Assert.Equal(["Held by the static event `Publisher.Changed`", "which calls a method on `Subscriber`"], group.FriendlySteps);
        // .NET 11 renamed MulticastDelegate._invocationList to _helperObject.
        Assert.Equal(["_invocationList", "_target"], group.Hops.Select(h => h.Field == "_helperObject" ? "_invocationList" : h.Field).OfType<string>());

        var findings = await Timed<HeapFindingsResult>(service, "heap.findings", About(id));
        var finding = Assert.Single(findings.Findings, f => f.RuleId == "wpf.event-handler");
        Assert.Equal(("Subscriber", 500L, "medium"), (finding.SourceHint, finding.Evidence[0].Count, finding.Confidence));
        Assert.DoesNotContain(findings.Findings, f => f.RuleId is "wpf.windows-not-released" or "wpf.static-reference" or "wpf.timer");
        Assert.Contains("dominators", _progress);
    }

    [SkippableTheory]
    [InlineData("net8.0")]
    [InlineData("net10.0")]
    public async Task The_owner_of_a_list_retains_exactly_what_it_holds(string tfm)
    {
        Skip.IfNot(Fixtures.HasRuntime(int.Parse(tfm[3..^2])), tfm + " is not installed");
        await using var fixture = await RunningFixture.StartAsync("AllocCount", tfm, "--hold", "120");
        await fixture.WaitForLineAsync("DONE ");
        using var service = Service();
        var id = await Take(service, fixture);
        var item = await Type(service, id, "LeakItem");
        var array = await Type(service, id, "LeakItem[]");
        var list = await Type(service, id, "System.Collections.Generic.List<LeakItem>");
        Assert.Equal((10_000L, 1L, 1L), (item.Count, array.Count, list.Count));

        var retained = await Timed<HeapRetainedTypesResult>(service, "heap.retainedByType", About(id) with { Limit = 500 });
        var payload = 3 * 8 + 64; // header + method table, length, 64 bytes
        Assert.Equal(list.Bytes + array.Bytes + item.Bytes + 10_000L * payload, retained.Rows.Single(r => r.TypeId == list.TypeId).RetainedBytes);
        Assert.Equal(item.Bytes + 10_000L * payload, retained.Rows.Single(r => r.TypeId == item.TypeId).RetainedBytes);
        var top = await Query<HeapDominatorResult>(service, "heap.topRetained", About(id) with { MyCodeOnly = true, Limit = 5 });
        Assert.Contains(top.Rows, r => r.TypeId == array.TypeId);
    }

    [Fact]
    public async Task Growth_over_three_snapshots_flags_the_growing_type_and_not_the_stable_one()
    {
        await using var fixture = await RunningFixture.StartAsync("AllocCount", "net10.0", "--grow", "1000", "--steps", "2", "--bulk", "500", "--hold", "120");
        using var service = Service();
        var ids = new List<string>();
        await fixture.WaitForLineAsync("STEP");
        ids.Add(await Take(service, fixture));
        await fixture.GoAsync();
        await fixture.WaitForLineAsync("STEP");
        ids.Add(await Take(service, fixture));
        await fixture.GoAsync();
        await fixture.WaitForLineAsync("DONE ");
        ids.Add(await Take(service, fixture));

        var result = await Timed<HeapLeakResult>(service, "heap.leakCandidates", About("") with { Ids = [.. ids] });
        var leak = Assert.Single(result.Rows, r => r.Type == "LeakItem");
        Assert.Equal([10_000L, 11_000, 12_000], leak.Counts);
        Assert.Equal(("high", true, 2000L), (leak.Confidence, leak.Suspected, leak.GrowthCount));
        Assert.True(leak.RetainedGrowthBytes >= 2000 * (24 + 88), leak.RetainedGrowthBytes.ToString());
        Assert.Contains("static field `Keep.Items`", leak.Why);
        Assert.DoesNotContain(result.Rows, r => r.Type is "Node" or "ThreadHeld");
        Assert.False(result.OnlyTwoSnapshots);

        var two = await Query<HeapLeakResult>(service, "heap.leakCandidates", About("") with { Ids = [ids[0], ids[2]] });
        Assert.True(two.OnlyTwoSnapshots);
        Assert.Equal("medium", two.Rows.Single(r => r.Type == "LeakItem").Confidence);
    }

    [SkippableTheory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task Closed_windows_are_reported_only_when_something_keeps_them(bool unsubscribe)
    {
        Skip.IfNot(OperatingSystem.IsWindows(), "WPF runs on Windows only");
        await using var fixture = await RunningFixture.StartAsync("StaticEventLeakWpf", "net10.0-windows", unsubscribe ? ["--hold", "120", "--unsubscribe"] : ["--hold", "120"]);
        await fixture.WaitForLineAsync("DONE ");
        using var service = Service();
        var id = await Take(service, fixture);
        var findings = (await Timed<HeapFindingsResult>(service, "heap.findings", About(id))).Findings;
        measured.Add($"WPF unsubscribe={unsubscribe}: " + string.Join("; ", findings.Select(f => $"{f.RuleId} {f.SourceHint} {f.Confidence} x{f.Evidence[0].Count}")));
        var ours = findings.Where(f => f.SourceHint == "LeakyWindow").Select(f => f.RuleId).Order().ToList();
        if (unsubscribe)
        {
            Assert.Empty(ours);
            return;
        }
        Assert.Equal(["wpf.event-handler", "wpf.windows-not-released"], ours);
        var handler = findings.Single(f => f.RuleId == "wpf.event-handler");
        Assert.Equal(("high", 20L), (handler.Confidence, handler.Evidence[0].Count));
        Assert.Contains("closed windows", handler.Evidence[0].Detail);
        Assert.Equal("Held by the static event `Theme.Changed`", handler.Evidence[0].Path[0]);
    }
}

/// <summary>The shipped host on a 2-million-object heap (one very long linked list): memory and time budget.</summary>
public sealed class LeakAnalysisBudgetTests(Measurements measured) : IClassFixture<Measurements>
{
    [Trait("Category", "Perf")]
    [Fact]
    public async Task Analysis_of_two_million_objects_stays_within_the_memory_budget()
    {
        var dir = Directory.CreateTempSubdirectory("kk-leak-big-").FullName;
        try
        {
            await using var fixture = await RunningFixture.StartAsync("AllocCount", "net10.0", "--bulk", "2000000", "--hold", "180");
            await fixture.WaitForLineAsync("DONE ");
            var ids = new List<string>();
            await using (var taker = HostProcess.Start())
                for (var i = 0; i < 2; i++)
                    ids.Add((await taker.RequestAsync("snapshot.take", new { pid = fixture.Process.Id, sessionsDir = dir, workspaceKey = "ws", force = true }))
                        .GetProperty("snapshot").GetProperty("snapshotId").GetString()!);

            // A fresh host, so the peak is the analysis alone.
            await using var host = HostProcess.Start();
            object About(string id) => new { sessionsDir = dir, workspaceKey = "ws", snapshotId = id, ids };
            var times = new List<string>();
            var objects = 0L;
            foreach (var type in new[] { "heap.summary", "heap.retainedByType", "heap.findings", "heap.leakCandidates" })
            {
                var clock = System.Diagnostics.Stopwatch.StartNew();
                var result = await host.RequestAsync(type, About(ids[1]));
                times.Add($"{type} {clock.ElapsedMilliseconds} ms");
                if (type == "heap.summary") objects = result.GetProperty("snapshot").GetProperty("objectCount").GetInt64();
                if (type == "heap.retainedByType") Assert.False(result.GetProperty("partial").GetBoolean());
            }
            var peak = host.PeakWorkingSet >> 20;
            measured.Add($"{objects} objects: {string.Join(", ", times)}; host peak working set {peak} MB");
            Perf.Record("retention2m.host.mb", peak);
            Assert.True(objects >= 2_000_000);
            Assert.True(peak is 0 or <= 450, $"host peak {peak} MB");
        }
        finally { Directory.Delete(dir, recursive: true); }
    }
}

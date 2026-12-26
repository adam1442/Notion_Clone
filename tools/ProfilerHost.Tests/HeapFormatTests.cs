using System.Buffers.Binary;
using System.Diagnostics;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;
using Xunit;

namespace ProfilerHost.Tests;

public sealed class HeapFormatTests(Measurements measured) : IDisposable, IClassFixture<Measurements>
{
    private readonly string _dir = Directory.CreateTempSubdirectory("kk-heap-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private (string Path, BuildResult Result) Build(SyntheticCapture capture, BuildOptions? options = null, string name = "heap.kheap")
    {
        var path = Path.Combine(_dir, name);
        return (path, SnapshotBuilder.Build(capture, path, options ?? new BuildOptions(), null, CancellationToken.None));
    }

    [Fact]
    public void A_snapshot_without_a_quota_deletes_no_old_session()
    {
        var old = Directory.CreateDirectory(Path.Combine(_dir, "ws", "old")).FullName;
        File.WriteAllText(Path.Combine(old, SessionStore.SessionFile), "{}");
        using (var big = File.Create(Path.Combine(old, SessionStore.TraceFile))) big.SetLength(2100L * 1024 * 1024); // over the former 2048 MB default
        var take = new SnapshotTakeParams { SessionsDir = _dir, WorkspaceKey = "ws" };
        SnapshotService.ApplyQuota(take, new HashSet<string>());
        Assert.True(Directory.Exists(old));
        SnapshotService.ApplyQuota(take with { QuotaMB = 1024 }, new HashSet<string>());
        Assert.False(Directory.Exists(old));
    }

    [Fact]
    public void Writer_and_reader_round_trip_a_small_graph()
    {
        var (path, result) = Build(SyntheticCapture.Small());
        Assert.Equal((7, 6L, 1, 1), (result.Objects, result.Edges, result.Roots, result.GarbageObjects));
        Assert.Equal(40 + 3 * 32 + 2 * 50 + 32, result.TotalBytes);
        Assert.Equal(result.TotalBytes - 32, result.ReachableBytes);
        using (var reader = KHeapReader.Open(path))
        {
            reader.Verify();
            Assert.Equal(new uint[] { 0, 5, 6, 6, 6, 6, 6, 6 }, reader.Column<uint>(KSection.FirstEdge));
            Assert.Equal(new uint[] { 1, 2, 3, 4, 5, 1 }, reader.Column<uint>(KSection.Edges));
            Assert.Equal(SyntheticCapture.AddressOf(6), reader.Column<ulong>(KSection.Address)[6]);
            Assert.Equal("App.Store.items", reader.Strings[reader.Column<KRoot>(KSection.Roots)[0].DescriptionId]);
        }

        using var view = new HeapView(path);
        var types = view.Types(new HeapParams());
        Assert.Equal(("App.Item", 3L, 96L), types.Rows.Where(r => r.Type == "App.Item").Select(r => (r.Type, r.Count, r.Bytes)).Single());
        Assert.Equal(4, view.Types(new HeapParams { IncludeGarbage = true }).Rows.Single(r => r.Type == "App.Item").Count);
        Assert.DoesNotContain(view.Types(new HeapParams { MyCodeOnly = true }).Rows, r => r.Type == "System.String");

        var item = view.Object(new HeapParams { Address = "0x" + SyntheticCapture.AddressOf(1).ToString("x") });
        Assert.Equal([("id", "-1"), ("next", "App.Item")], item.Fields.Select(f => (f.Name, f.Value)));
        Assert.Equal(item.Address, item.Fields[1].Address); // self-reference
        var summary = view.Summary(new SnapshotInfo(), new HeapParams());
        var duplicate = Assert.Single(summary.Strings.Duplicates);
        Assert.Equal(("سلام world", 2L, 50L), (duplicate.Text, duplicate.Count, duplicate.WastedBytes));
    }

    [Fact]
    public void Zero_edges_and_empty_heap()
    {
        var capture = new SyntheticCapture { Count = 3 };
        capture.Type("App.Lonely");
        var (path, result) = Build(capture);
        Assert.Equal((3, 0L, 3), (result.Objects, result.Edges, result.GarbageObjects));
        using (var view = new HeapView(path)) Assert.Equal(3, view.Types(new HeapParams { IncludeGarbage = true }).TotalCount);
        var (empty, none) = Build(new SyntheticCapture(), name: "empty.kheap");
        Assert.Equal(0, none.Objects);
        using var reader = KHeapReader.Open(empty);
        reader.Verify();
    }

    [Fact]
    public void More_than_65536_objects_and_16_million_edges()
    {
        const int n = 200_000, degree = 85; // 17 M > 2^24
        var capture = new SyntheticCapture { Count = n, ReferencesOf = i => Enumerable.Range(1, degree).Select(k => (i + k) % n) };
        capture.Type("App.Dense");
        capture.RootList = [(0, KRootKind.Stack, "local")];
        var (path, result) = Build(capture);
        Assert.Equal((long)n * degree, result.Edges);
        Assert.True(result.Edges > 1 << 24);
        Assert.Equal(0, result.GarbageObjects);
        using var reader = KHeapReader.Open(path);
        var first = reader.Column<uint>(KSection.FirstEdge);
        var edges = reader.Column<uint>(KSection.Edges);
        Assert.Equal((uint)(n * degree), first[n]);
        Assert.Equal((uint)0, edges[first[n - 1]]);
    }

    [Fact]
    public void Damaged_truncated_and_newer_files_are_refused_with_a_reason()
    {
        var (path, _) = Build(SyntheticCapture.Small());
        var good = File.ReadAllBytes(path);
        string Fails(byte[] bytes)
        {
            File.WriteAllBytes(path, bytes);
            return Assert.Throws<KHeapException>(() =>
            {
                using var reader = KHeapReader.Open(path);
                reader.Verify();
            }).Message;
        }

        var flipped = (byte[])good.Clone();
        flipped[^1] ^= 1;
        Assert.Contains("checksum", Fails(flipped));
        Assert.Contains("damaged", Fails(good[..(good.Length - 20)]));
        var newer = (byte[])good.Clone();
        BinaryPrimitives.WriteUInt32LittleEndian(newer.AsSpan(8), 2);
        Assert.Contains("format version 2", Fails(newer));
        Assert.Contains("not a Kekenik", Fails("hello"u8.ToArray()));
        Assert.Equal(0xCBF43926u, Crc32.Append(0, "123456789"u8));
    }

    [Fact]
    public void Caps_give_a_labelled_partial_result_and_no_garbage_claims()
    {
        var (path, result) = Build(SyntheticCapture.Small(100), new BuildOptions { MaxObjects = 10 });
        Assert.True(result.Partial);
        Assert.Contains("limit of 10 objects", result.PartialReason);
        Assert.Null(result.GarbageObjects);
        using var view = new HeapView(path);
        Assert.True(view.Partial);

        var (_, fewEdges) = Build(SyntheticCapture.Small(100), new BuildOptions { MaxEdges = 5 }, "e.kheap");
        Assert.Equal((5L, true), (fewEdges.Edges, fewEdges.Partial));
        var (_, fewValues) = Build(SyntheticCapture.Small(100), new BuildOptions { MaxValueBytes = 100 }, "v.kheap");
        Assert.True(fewValues.ValuesTruncated);
        Assert.False(fewValues.Partial);
        var (typesPath, typesOnly) = Build(SyntheticCapture.Small(), new BuildOptions { TypesOnly = true }, "t.kheap");
        Assert.Equal((7, 0L, (int?)null), (typesOnly.Objects, typesOnly.Edges, typesOnly.GarbageObjects));
        using var types = new HeapView(typesPath);
        Assert.Equal(7, types.Types(new HeapParams()).TotalCount);
    }

    [Fact]
    public void Diff_and_growth_trend_are_by_type()
    {
        var paths = new[] { 3, 5, 9 }.Select((items, i) => Build(SyntheticCapture.Small(items), name: $"{i}.kheap").Path).ToArray();
        using var a = new HeapView(paths[0]);
        using var b = new HeapView(paths[1]);
        using var c = new HeapView(paths[2]);
        var diff = HeapView.Diff(a, c, new HeapParams());
        var row = Assert.Single(diff.Rows);
        Assert.Equal(("App.Item", 3L, 9L, 6L, 192L), (row.Type, row.CountA, row.CountB, row.DeltaCount, row.DeltaBytes));
        var trend = HeapView.Trend([a.TypeTotals(false), b.TypeTotals(false), c.TypeTotals(false)], false, new HeapParams());
        Assert.Equal([3L, 5L, 9L], Assert.Single(trend.Rows).Counts);
    }

    [Fact]
    public void Preflight_warns_and_the_estimate_is_capped()
    {
        const long mb = 1 << 20;
        Assert.Empty(SnapshotService.Preflight(200 * mb, 2000 * mb, 20_000 * mb, false, true));
        var warnings = SnapshotService.Preflight(2000 * mb, 100 * mb, 500 * mb, false, true);
        Assert.Equal(["E_LOW_MEMORY", "E_LOW_DISK"], warnings.Select(w => w.Code));
        Assert.Contains("estimate", warnings[0].Message);
        Assert.Equal(450 * mb, SnapshotService.Estimate(100_000 * mb, false, false).RamBytes);
    }

    [Fact]
    public void Quick_snapshots_share_the_quota_with_sessions()
    {
        foreach (var (id, day) in new[] { ("snap-old", "01"), ("snap-new", "02") })
        {
            var dir = Path.Combine(SnapshotStore.Parent(_dir, "ws", null), id);
            Directory.CreateDirectory(dir);
            File.WriteAllBytes(Path.Combine(dir, SnapshotStore.HeapFile), new byte[4000]);
            SnapshotStore.Write(dir, new SnapshotInfo { SnapshotId = id, TakenUtc = $"2026-01-{day}" });
        }
        Assert.Equal(["snap-old"], SessionStore.EnforceQuota(_dir, 6000));
        Assert.Equal("snap-new", Assert.Single(SnapshotStore.List(_dir, "ws", null)).SnapshotId);
        Assert.Equal("E_BAD_REQUEST", Assert.Throws<ProtocolException>(() => SnapshotStore.Find(_dir, "ws", null, "../x")).Code);
    }

    [Fact]
    public void A_dump_left_by_a_killed_host_is_removed()
    {
        var dir = Path.Combine(SnapshotStore.Parent(_dir, "ws", null), "snap-dead");
        Directory.CreateDirectory(dir);
        File.WriteAllText(Path.Combine(dir, "capture.dmp.tmp"), "memory");
        SnapshotStore.RemoveLeftovers(_dir, "ws", TimeSpan.FromHours(1));
        Assert.True(Directory.Exists(dir)); // could still be in the making
        SnapshotStore.RemoveLeftovers(_dir, "ws", TimeSpan.Zero);
        Assert.False(Directory.Exists(dir));
    }

    /// <summary>Budget: heap analysis of 2 M objects ≤ 450 MB (SPEC.md).</summary>
    [Trait("Category", "Perf")]
    [Fact]
    public async Task Two_million_objects_stay_within_the_memory_budget()
    {
        const int n = 2_000_000;
        var capture = new SyntheticCapture { Count = n, ReferencesOf = i => i + 3 < n ? [i + 1, i + 2, i + 3] : [] };
        capture.Type("App.Node", fields: [new HeapFieldDef("n", "System.Int32", KFieldKind.Signed), new HeapFieldDef("a", "App.Node", KFieldKind.Reference)]);
        capture.RootList = [(0, KRootKind.Static, "App.Head")];

        GC.Collect(GC.MaxGeneration, GCCollectionMode.Aggressive, true, true);
        using var self = Process.GetCurrentProcess();
        var before = self.WorkingSet64;
        var peak = before;
        using var stop = new CancellationTokenSource();
        var sampler = Task.Run(async () =>
        {
            while (!stop.IsCancellationRequested)
            {
                self.Refresh();
                peak = Math.Max(peak, self.WorkingSet64);
                await Task.Delay(10);
            }
        });
        var sessions = Path.Combine(_dir, "s");
        var ids = new[] { "snap-a", "snap-b" };
        BuildResult? result = null;
        var clock = Stopwatch.StartNew();
        foreach (var id in ids)
        {
            var dir = Path.Combine(SnapshotStore.Parent(sessions, "ws", null), id);
            Directory.CreateDirectory(dir);
            result = SnapshotBuilder.Build(capture, Path.Combine(dir, SnapshotStore.HeapFile), new BuildOptions(), null, CancellationToken.None);
            SnapshotStore.Write(dir, new SnapshotInfo { SnapshotId = id });
        }
        var buildMs = clock.ElapsedMilliseconds / ids.Length;
        await stop.CancelAsync();
        await sampler;
        Assert.Equal((n, false, 0), (result!.Objects, result.Partial, result.GarbageObjects));

        // Queries are measured in a real host process, from its own peak working set.
        await using var host = HostProcess.Start();
        var common = new { sessionsDir = sessions, workspaceKey = "ws", snapshotId = "snap-a", a = "snap-a", b = "snap-b" };
        foreach (var type in new[] { "heap.summary", "heap.types", "heap.diff" }) await host.RequestAsync(type, common);
        var hostPeak = host.PeakWorkingSet;
        measured.Add($"2M objects, {result.Edges} edges: file {result.FileBytes >> 20} MB, build {buildMs} ms, "
            + $"build peak +{(peak - before) >> 20} MB (test process), query host peak {hostPeak >> 20} MB");
        Perf.Record("kheap2m.build.mb", (peak - before) / 1048576.0);
        Perf.Record("kheap2m.build.ms", buildMs);
        Perf.Record("kheap2m.query.mb", hostPeak / 1048576.0);
        Assert.True(peak - before < 450L << 20, $"build used {(peak - before) >> 20} MB");
        Assert.True(hostPeak < 450L << 20, $"host used {hostPeak >> 20} MB");
    }
}

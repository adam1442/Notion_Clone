using System.Diagnostics;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Heap.Paths;
using ProfilerHost.Core.Heap.Retention;
using ProfilerHost.Core.Protocol;
using Xunit;
using Xunit.Abstractions;

namespace ProfilerHost.Tests;

/// <summary>Dominators, retained sizes and paths on graphs whose answers are computed by hand or by brute force.</summary>
public sealed class RetentionTests(ITestOutputHelper output) : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("kk-ret-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private static (uint[] First, uint[] Edges) Csr(int n, params (int From, int To)[] edges)
    {
        var first = new uint[n + 1];
        foreach (var e in edges) first[e.From + 1]++;
        for (var i = 0; i < n; i++) first[i + 1] += first[i];
        return (first, edges.OrderBy(e => e.From).Select(e => (uint)e.To).ToArray());
    }

    private static DominatorTree Tree(uint[] sizes, int[] roots, params (int, int)[] edges)
    {
        var (first, targets) = Csr(sizes.Length, edges);
        return DominatorTree.Compute(first, targets, sizes, roots);
    }

    [Fact]
    public void Diamond_cycle_chain_and_unreachable_have_the_hand_computed_answers()
    {
        // 0 → 1, 2; both → 3 → 4 ⇄ 5; 6 → 3 is unreachable.
        var t = Tree([1, 2, 4, 8, 16, 32, 64], [0], (0, 1), (0, 2), (1, 3), (2, 3), (3, 4), (4, 5), (5, 4), (6, 3));
        Assert.Equal([-1, 0, 0, 0, 3, 4, -2], t.Idom);
        // Shallow "reachable from 1" would be 2+8+16+32 = 58 and from 2 would count 3..5 again; neither dominates 3.
        Assert.Equal([63UL, 2, 4, 56, 48, 32, 0], t.Retained);
        Assert.Equal(6, t.ReachableCount);
    }

    [Fact]
    public void An_object_held_by_two_roots_belongs_to_neither()
    {
        var t = Tree([10, 20, 30, 40], [0, 1], (0, 2), (1, 2), (2, 3));
        Assert.Equal([-1, -1, -1, 2], t.Idom);
        Assert.Equal([10UL, 20, 70, 40], t.Retained);
        // A root that is also referenced by another root is still only dominated by the super-root.
        Assert.Equal([-1, -1], Tree([1, 1], [0, 1], (0, 1)).Idom);
    }

    [Fact]
    public void Retained_by_type_counts_only_the_topmost_instance()
    {
        // Node(0) → Node(1) → Blob(2); Node(3) alone.
        var t = Tree([10, 10, 100, 10], [0, 3], (0, 1), (1, 2));
        Assert.Equal([130UL, 100], t.RetainedByGroup([0u, 0, 1, 0], 2));
    }

    [Fact]
    public void Random_graphs_match_the_brute_force_definition()
    {
        var random = new Random(7);
        for (var round = 0; round < 300; round++)
        {
            var n = random.Next(1, 14);
            var edges = Enumerable.Range(0, random.Next(0, 3 * n)).Select(_ => (random.Next(n), random.Next(n))).ToArray();
            var roots = Enumerable.Range(0, random.Next(1, 3)).Select(_ => random.Next(n)).Distinct().ToArray();
            var sizes = Enumerable.Range(0, n).Select(_ => (uint)random.Next(1, 100)).ToArray();
            var tree = Tree(sizes, roots, edges);

            HashSet<int> Reach(int without)
            {
                var seen = new HashSet<int>(roots.Where(r => r != without));
                var queue = new Queue<int>(seen);
                while (queue.TryDequeue(out var from))
                    foreach (var (a, b) in edges)
                        if (a == from && b != without && seen.Add(b)) queue.Enqueue(b);
                return seen;
            }
            var all = Reach(-1);
            for (var i = 0; i < n; i++)
            {
                if (!all.Contains(i)) { Assert.Equal(DominatorTree.Unreachable, tree.Idom[i]); continue; }
                var remaining = Reach(i);
                Assert.Equal((ulong)all.Where(o => !remaining.Contains(o)).Sum(o => sizes[o]), tree.Retained[i]);
            }
        }
    }

    [Fact]
    public void A_very_long_chain_does_not_overflow_the_stack_and_can_be_cancelled()
    {
        const int n = 2_000_000;
        var first = Enumerable.Range(0, n + 1).Select(i => (uint)Math.Min(i, n - 1)).ToArray();
        var edges = Enumerable.Range(1, n - 1).Select(i => (uint)i).ToArray();
        var sizes = Enumerable.Repeat(1u, n).ToArray();
        var clock = Stopwatch.StartNew();
        var tree = DominatorTree.Compute(first, edges, sizes, [0]);
        output.WriteLine($"2M chain dominators: {clock.ElapsedMilliseconds} ms");
        Assert.Equal((ulong)n, tree.Retained[0]);
        Assert.Equal(n - 2, tree.Idom[n - 1]);
        using var cancelled = new CancellationTokenSource();
        cancelled.Cancel();
        Assert.ThrowsAny<OperationCanceledException>(() => DominatorTree.Compute(first, edges, sizes, [0], ct: cancelled.Token));
        Assert.ThrowsAny<OperationCanceledException>(() => RootSearch.Run(n, first, edges, [new KRoot { Object = 0, Kind = 1 }], cancelled.Token));
    }

    [Fact]
    public void Very_deep_paths_keep_the_start_and_the_end()
    {
        const int n = 30_000;
        var first = Enumerable.Range(0, n + 1).Select(i => (uint)Math.Min(i, n - 1)).ToArray();
        var edges = Enumerable.Range(1, n - 1).Select(i => (uint)i).ToArray();
        var search = RootSearch.Run(n, first, edges, [new KRoot { Object = 0, Kind = 1 }]);
        var path = search.PathTo(n - 1);
        Assert.Equal((n - 1, RootSearch.Head + RootSearch.Tail), (search.DepthOf(n - 1), path.Count));
        Assert.Equal(Enumerable.Range(0, RootSearch.Head).Concat(Enumerable.Range(n - RootSearch.Tail, RootSearch.Tail)), path);
        // Just under the limit nothing is left out.
        var whole = RootSearch.Head + RootSearch.Tail - 1;
        Assert.Equal(Enumerable.Range(0, whole + 1), search.PathTo(whole));
    }

    [Fact]
    public void Unknown_parents_are_refused()
    {
        using var view = FakeHeap.StaticEvent(2).Open(_dir);
        Assert.Throws<ProtocolException>(() => view.DominatorRows(new HeapParams { Address = "0x1" }));
        Assert.Throws<ProtocolException>(() => view.DominatorRows(new HeapParams { Parent = 1_000_000 }));
    }

    [Fact]
    public void A_static_event_leak_reads_as_two_plain_sentences()
    {
        using var view = FakeHeap.StaticEvent(500).Open(_dir);
        var type = view.TypeIdOf("App.Subscriber", "App")!.Value;
        var result = view.Paths(new HeapParams { TypeId = type });
        Assert.Equal((500, 500, 0), (result.Instances, result.Sampled, result.Unreached));
        var group = Assert.Single(result.Groups);
        Assert.Equal(500, group.Count);
        Assert.Equal(["Held by the static event `Publisher.Changed`", "which calls a method on `Subscriber`"], group.FriendlySteps);
        Assert.Equal(["System.EventHandler", "System.Object[]", "System.EventHandler", "App.Subscriber"], group.Hops.Select(h => h.Type));
        Assert.Equal([null, "_invocationList", null, "_target"], group.Hops.Select(h => h.Field));
        Assert.Equal(0, group.Hops[2].Index);
        Assert.Null(group.Hops[0].RetainedBytes); // not computed yet
        view.Dominators();
        Assert.NotNull(view.Paths(new HeapParams { TypeId = type }).Groups[0].Hops[0].RetainedBytes);
        Assert.True(File.Exists(Path.Combine(_dir, "heap.kdom")));
        using var again = new HeapView(Path.Combine(_dir, "heap.kheap"));
        Assert.Equal(view.Dominators()!.Retained, again.Dominators()!.Retained);
    }

    [Fact]
    public void Collections_closures_and_chains_are_summarised()
    {
        var h = new FakeHeap();
        var items = Enumerable.Range(0, 1200).Select(_ => h.New("App.Item")).ToList();
        var vm = h.New("App.MainViewModel").Set("<Items>k__BackingField", h.List("App.Item", items));
        var closure = h.New("App.MainViewModel+<>c__DisplayClass1_0").Set("<>4__this", vm);
        h.Root(h.Delegate(closure), KRootKind.Static, "App.EventBus.Changed");
        object? next = null;
        for (var i = 0; i < 5000; i++) next = h.New("App.Node").Set("next", next);
        h.Root((FakeHeap.Obj)next!, KRootKind.Static, "App.Store.head");
        using var view = h.Open(_dir);

        var steps = view.Paths(new HeapParams { TypeId = view.TypeIdOf("App.Item", "App") }).Groups[0].FriendlySteps;
        Assert.Equal(
        [
            "Held by the static event `EventBus.Changed`", "which runs a lambda defined in `MainViewModel`",
            "which references `MainViewModel` (field `this`)", "which keeps a list of 1 200 `Item` objects",
        ], steps);

        // The first node created is the far end of the chain.
        var far = view.Instances(new HeapParams { TypeId = view.TypeIdOf("App.Node", "App"), Limit = 1 }).Rows[0].Address;
        var group = view.Paths(new HeapParams { Address = far }).Groups[0];
        Assert.True(group.Hops.Count <= 3, group.Signature);
        Assert.Equal(5000, group.Hops.Sum(x => x.Repeat));
    }

    [Fact]
    public void Lasting_roots_explain_before_stack_roots_and_other_holders_are_listed()
    {
        var h = new FakeHeap();
        var shared = h.New("App.Shared");
        var holder = h.New("App.Holder").Set("value", shared);
        var cache = h.New("App.Cache").Set("entry", shared);
        h.Root(h.New("App.Root").Set("holder", holder), KRootKind.Static, "App.A.root");
        h.Root(h.New("App.Root").Set("holder", h.New("App.Box").Set("inner", cache)), KRootKind.StrongHandle, "Strong handle");
        h.Root(shared, KRootKind.Stack, "local in App.Program.Main");
        var temporary = h.Root(h.New("App.Temp"), KRootKind.Stack, "local in App.Program.Main");
        using var view = h.Open(_dir);

        var paths = view.Paths(new HeapParams { ObjectIndex = shared.Index });
        Assert.Equal(["Held by the static field `A.root`", "which references `Holder` (field `holder`)", "which references `Shared` (field `value`)"],
            paths.Groups[0].FriendlySteps);
        Assert.Equal(2, paths.Groups.Count); // the handle → box → cache way; the stack root itself is the object
        Assert.Equal("strongHandle", paths.Groups[1].RootKind);
        var stack = view.Paths(new HeapParams { ObjectIndex = temporary.Index }).Groups[0];
        Assert.True(stack.MayBeConservative);
        Assert.Equal("Held by a local variable in `Program.Main` (may be conservative)", stack.FriendlySteps[0]);
    }

    [Fact]
    public void Dominator_views_group_by_type_and_say_what_would_be_freed()
    {
        var h = new FakeHeap();
        var items = Enumerable.Range(0, 4).Select(_ => h.New("App.Item", 100).Set("data", h.New("System.Byte[]", 1000))).ToList();
        var list = h.List("App.Item", items);
        h.Root(list, KRootKind.Static, "App.Store.items");
        using var view = h.Open(_dir);
        var total = 32 + 32 + 4 * 1100;

        var top = view.DominatorRows(new HeapParams());
        Assert.Equal((long)total, Assert.Single(top.Rows).RetainedBytes);
        Assert.Equal(100, top.Rows[0].Percent);
        var array = view.DominatorRows(new HeapParams { Parent = top.Rows[0].ObjectIndex }).Rows.Single();
        var group = view.DominatorRows(new HeapParams { Parent = array.ObjectIndex }).Rows.Single();
        Assert.Equal(("type", 4L, 4400L), (group.Kind, group.Count, group.RetainedBytes));
        Assert.Equal("If these 4 objects were released, about 4.3 KB would be freed", group.Label);
        Assert.Equal(4, view.DominatorRows(new HeapParams { Parent = array.ObjectIndex, TypeId = group.TypeId }).Total);

        var byType = view.RetainedByType(new HeapParams()).Rows;
        Assert.Equal((4400L, 400L), (byType.Single(r => r.Type == "App.Item").RetainedBytes!.Value, byType.Single(r => r.Type == "App.Item").Bytes));
        Assert.Equal("System.Collections.Generic.List<App.Item>", view.TopRetained(new HeapParams { Limit = 1 }).Rows[0].Type);
    }

    [Fact]
    public void Over_the_memory_budget_the_views_say_so_instead_of_failing()
    {
        using var view = FakeHeap.StaticEvent(20).Open(_dir);
        view.DominatorBudgetBytes = 10;
        var rows = view.RetainedByType(new HeapParams());
        Assert.True(rows.Partial);
        Assert.Contains("too", rows.PartialReason!.Replace("this large", "too large"));
        Assert.All(rows.Rows, r => Assert.Null(r.RetainedBytes));
        Assert.Empty(view.TopRetained(new HeapParams()).Rows);
        Assert.NotEmpty(view.Paths(new HeapParams { TypeId = view.TypeIdOf("App.Subscriber", "App") }).Groups);
    }

    [Trait("Category", "Perf")]
    [Fact]
    public void One_million_objects_are_searched_within_the_budget()
    {
        const int n = 1_000_000;
        var capture = new SyntheticCapture { Count = n };
        var node = capture.Type("App.Node");
        capture.TypeOf = _ => node;
        capture.ReferencesOf = i => new[] { 2 * i + 1, 2 * i + 2, i / 2 }.Where(x => x < n && x != i);
        capture.RootList = [(0, KRootKind.Static, "App.Tree.root")];
        var path = Path.Combine(_dir, "big.kheap");
        SnapshotBuilder.Build(capture, path, new BuildOptions { IncludeValues = false }, null, CancellationToken.None);
        using var view = new HeapView(path);

        var allocated = GC.GetTotalAllocatedBytes(true);
        var clock = Stopwatch.StartNew();
        var paths = view.Paths(new HeapParams { TypeId = 0 });
        var pathMs = clock.ElapsedMilliseconds;
        clock.Restart();
        var tree = view.Dominators()!;
        var domMs = clock.ElapsedMilliseconds;
        output.WriteLine($"1M objects / ~3M refs: paths {pathMs} ms, dominators {domMs} ms, allocated {(GC.GetTotalAllocatedBytes(true) - allocated) >> 20} MB, peak working set {Process.GetCurrentProcess().PeakWorkingSet64 >> 20} MB");
        Perf.Record("paths1m.ms", pathMs);
        Perf.Record("dominators1m.ms", domMs);
        Assert.Equal((ulong)n * 24, tree.Retained[0]);
        Assert.NotEmpty(paths.Groups);
        Assert.True(pathMs < 4000, $"paths took {pathMs} ms"); // target < 2 s; slack for shared CI machines
    }
}

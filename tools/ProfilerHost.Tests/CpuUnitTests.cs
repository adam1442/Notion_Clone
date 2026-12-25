using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Symbols;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>The aggregator with hand-made samples: every expected number is exact.</summary>
public sealed class CpuUnitTests : IDisposable
{
    private readonly string _path = Path.Combine(Path.GetTempPath(), "kk-" + Guid.NewGuid().ToString("n") + ".kca");
    private readonly CpuCacheBuilder _b = new();
    private readonly SymbolResolver _symbols = new();

    public void Dispose()
    {
        _symbols.Dispose();
        File.Delete(_path);
    }

    private StackRef Stack(params string[] leafFirst) =>
        _b.Stack(leafFirst.Select(n => _b.Method(new RawMethod(n, n.StartsWith("System.", StringComparison.Ordinal) ? "System.Private.CoreLib" : "App"))).ToArray());

    private CpuViews Build(long lost = 0)
    {
        _b.Write(_path, 1000, lost, 0, 0);
        return new CpuViews(CpuData.TryLoad(_path)!, _symbols);
    }

    private static QueryResult Query(CpuViews v, string view, QueryParams? q = null) => v.Query((q ?? new()) with { View = view }, default);

    private static HotSpotRow Hot(CpuViews v, string name, QueryParams? q = null) =>
        Query(v, "cpu.hotspots", q).Rows.Cast<HotSpotRow>().Single(r => r.Method.Name == name);

    /// <summary>Thread 1: 10 samples of Main→A, then 5 of Main→B→A, 1 ms apart. Thread 2: 5 samples of Main→B.</summary>
    private CpuViews TwoThreads()
    {
        var a = Stack("App.P.A()", "App.P.Main()");
        var ba = Stack("App.P.A()", "App.P.B()", "App.P.Main()");
        var b = Stack("App.P.B()", "App.P.Main()");
        for (var t = 0; t < 15; t++)
        {
            _b.Add(1, t, false, t < 10 ? a : ba);
            if (t < 5) _b.Add(2, t, false, b);
        }
        return Build();
    }

    [Fact]
    public void Inclusive_and_exclusive_times_come_from_timestamps()
    {
        var v = TwoThreads();
        Assert.Equal((15L, 15L, 15.0), (Hot(v, "P.A").InclusiveSamples, Hot(v, "P.A").ExclusiveSamples, Hot(v, "P.A").ExclusiveMs));
        Assert.Equal((10L, 5L), (Hot(v, "P.B").InclusiveSamples, Hot(v, "P.B").ExclusiveSamples));
        Assert.Equal((20L, 0L, 100.0), (Hot(v, "P.Main").InclusiveSamples, Hot(v, "P.Main").ExclusiveSamples, Hot(v, "P.Main").PercentOfTotal));
        Assert.Equal(1.0, v.Data.Meta.MedianIntervalMs);
    }

    [Fact]
    public void Thread_and_range_filters()
    {
        var v = TwoThreads();
        Assert.Equal(5, Query(v, "cpu.hotspots", new() { Threads = [2] }).Summary.TotalSamples);
        var late = Query(v, "cpu.hotspots", new() { Range = new(10, 15) });
        Assert.Equal(5, late.Summary.TotalSamples);
        Assert.Equal(5, Hot(v, "P.B", new() { Range = new(10, 15) }).InclusiveSamples);
        Assert.Equal(0, Query(v, "cpu.hotspots", new() { Range = new(500, 600) }).Total);
    }

    [Fact]
    public void Call_tree_callers_callees_and_hot_path()
    {
        var v = TwoThreads();
        var root = Assert.Single(Query(v, "cpu.calltree").Rows.Cast<CallTreeRow>());
        Assert.Equal(("P.Main", 20L, 2), (root.Method.Name, root.InclusiveSamples, root.ChildCount));
        var children = Query(v, "cpu.calltree", new() { ParentId = root.Id }).Rows.Cast<CallTreeRow>().ToArray();
        Assert.Equal(["P.A", "P.B"], children.Select(c => c.Method.Name));
        Assert.Equal([10L, 10L], children.Select(c => c.InclusiveSamples));
        Assert.Equal(["P.Main", "P.A"], Query(v, "cpu.calltree", new() { Mode = "hotPath" }).Rows.Cast<CallTreeRow>().Select(c => c.Method.Name));

        var a = Hot(v, "P.A").MethodId.ToString();
        var self = Assert.Single(Query(v, "cpu.callers", new() { Filter = a }).Rows.Cast<CallTreeRow>());
        Assert.Equal(15, self.InclusiveSamples);
        var callers = Query(v, "cpu.callers", new() { Filter = a, ParentId = self.Id }).Rows.Cast<CallTreeRow>().ToArray();
        Assert.Equal([("P.Main", 10L), ("P.B", 5L)], callers.Select(c => (c.Method.Name, c.InclusiveSamples)));

        var b = Hot(v, "P.B").MethodId.ToString();
        var bRoot = Assert.Single(Query(v, "cpu.callees", new() { Filter = b }).Rows.Cast<CallTreeRow>());
        var callee = Assert.Single(Query(v, "cpu.callees", new() { Filter = b, ParentId = bRoot.Id }).Rows.Cast<CallTreeRow>());
        Assert.Equal(("P.A", 5L), (callee.Method.Name, callee.InclusiveSamples));

        var bottomUp = Query(v, "cpu.calltree", new() { Mode = "bottomUp" }).Rows.Cast<CallTreeRow>().ToArray();
        Assert.Equal([("P.A", 15L), ("P.B", 5L)], bottomUp.Select(c => (c.Method.Name, c.InclusiveSamples)));
    }

    [Fact]
    public void Recursion_counts_a_sample_once_per_method()
    {
        var deep = Stack("App.R.Down(int32)", "App.R.Down(int32)", "App.R.Down(int32)", "App.P.Main()");
        for (var t = 0; t < 8; t++) _b.Add(1, t, false, deep);
        var v = Build();
        Assert.Equal((8L, 8L, 100.0), (Hot(v, "R.Down").InclusiveSamples, Hot(v, "R.Down").ExclusiveSamples, Hot(v, "R.Down").PercentOfTotal));
        var self = Assert.Single(Query(v, "cpu.callers", new() { Filter = Hot(v, "R.Down").MethodId.ToString() }).Rows.Cast<CallTreeRow>());
        Assert.Equal(8, self.InclusiveSamples);
    }

    [Fact]
    public void Waiting_native_and_idle_are_told_apart()
    {
        var sleep = Stack("System.Threading.Thread.Sleep(int32)", "App.P.Main()");
        var native = Stack("App.P.Compress()", "App.P.Main()");
        var idle = Stack("System.Threading.LowLevelLifoSemaphore.WaitNative()", "System.Threading.PortableThreadPool+WorkerThread.WorkerThreadStart()");
        var own = Stack("System.Threading.WaitHandle.WaitOneNoCheck(int32)", "System.Diagnostics.Tracing.CounterGroup.PollForValues()");
        for (var t = 0; t < 4; t++)
        {
            _b.Add(1, t, true, sleep);
            _b.Add(2, t, true, idle);
            _b.Add(3, t, false, own);
        }
        _b.Add(1, 4, true, native);
        var v = Build();

        var all = Query(v, "cpu.hotspots").Summary;
        Assert.Equal((5L, 0L, 4L, 1L, 8L), (all.TotalSamples, all.RunningSamples, all.WaitingSamples, all.NativeSamples, all.IdleSamplesHidden));
        Assert.Equal(4, Hot(v, "Thread.Sleep").WaitSamples);
        Assert.Equal(0, Query(v, "cpu.hotspots", new() { Samples = "running" }).Total);
        Assert.Equal(13, Query(v, "cpu.hotspots", new() { IncludeIdle = true }).Summary.TotalSamples);
        var threads = Query(v, "cpu.threads").Rows.Cast<ThreadRow>().ToArray();
        Assert.Equal([1], threads.Select(t => t.ThreadId));
        Assert.True(Query(v, "cpu.threads", new() { IncludeIdle = true }).Rows.Cast<ThreadRow>().Single(t => t.ThreadId == 2).IsThreadPool);
    }

    [Fact]
    public void Lost_events_and_holes_are_reported()
    {
        var a = Stack("App.P.A()");
        for (var t = 0; t < 10; t++) _b.Add(1, t, false, a);
        _b.Add(1, 500, false, a); // a hole: this sample stands for one interval, not 491 ms
        var v = Build(lost: 7);
        var result = Query(v, "cpu.hotspots");
        Assert.True(result.Partial);
        Assert.Equal(7, result.LostEvents);
        Assert.Equal(new Gap(9, 500), Assert.Single(result.Summary.Gaps));
        Assert.InRange(result.Summary.TotalMs, 11, 11.1);
    }

    [Fact]
    public void Framework_frames_collapse_and_my_code_filters()
    {
        var s = Stack("System.Linq.Y()", "System.Linq.X()", "App.P.Main()", "System.Threading.Start()");
        for (var t = 0; t < 4; t++) _b.Add(1, t, false, s);
        var v = Build();
        var mine = Assert.Single(Query(v, "cpu.hotspots", new() { MyCodeOnly = true }).Rows.Cast<HotSpotRow>());
        Assert.Equal("P.Main", mine.Method.Name);
        var collapsed = new QueryParams { CollapseExternal = true, UserModules = ["App.dll"] };
        var path = new List<string>();
        for (int? parent = null; ; )
        {
            var row = Query(v, "cpu.calltree", collapsed with { ParentId = parent }).Rows.Cast<CallTreeRow>().SingleOrDefault();
            if (row is null) break;
            path.Add(row.Method.Name);
            parent = row.Id;
        }
        Assert.Equal(["[External code]", "P.Main", "[External code]"], path);
    }

    [Fact]
    public void Deep_stacks_are_marked_as_truncated()
    {
        var s = Stack(Enumerable.Repeat("App.R.Down(int32)", CpuCacheBuilder.MaxStackDepth).ToArray());
        _b.Add(1, 0, false, s);
        var v = Build();
        Assert.Equal(1, Query(v, "cpu.hotspots").Summary.TruncatedStacks);
        Assert.Equal(CpuData.TruncatedMethod, Assert.Single(Query(v, "cpu.calltree").Rows.Cast<CallTreeRow>()).MethodId);
    }

    [Fact]
    public void Flame_merges_narrow_boxes_and_stays_under_the_limit()
    {
        for (var i = 0; i < 3000; i++) _b.Add(1, i, false, Stack($"App.P.M{i}()", "App.P.Main()"));
        var v = Build();
        var rows = Query(v, "cpu.flame", new() { Limit = 100 }).Rows.Cast<FlameRow>().ToArray();
        Assert.True(rows.Length <= 100);
        Assert.Equal(3000, rows.Single(r => r.Merged > 0).Samples);
        Assert.Equal(1.0, rows.Single(r => r.Depth == 0).WidthFraction);
    }

    [Fact]
    public void Timeline_is_bounded_and_keeps_peaks()
    {
        var a = Stack("App.P.A()");
        for (var t = 0; t < 10; t++) _b.Add(1, t, false, a);
        var series = Query(Build(), "timeline.series").Series!;
        Assert.Equal(["cpu.ui", "cpu.pool", "cpu.other"], series.Select(s => s.Id));
        Assert.Equal(100, series[2].V[0]); // 10 samples in the first 100 ms
        var values = Enumerable.Range(0, 100_000).Select(i => i == 54_321 ? 9.0 : 1.0).ToArray();
        var (index, reduced) = Downsample.MinMax(values, 2000);
        Assert.True(index.Length <= 2000);
        Assert.Contains(9.0, reduced);
    }

    [Theory]
    [InlineData("Program+<>c__DisplayClass0_0.<<Main>$>b__0()", false, "Program.Main (lambda)")]
    [InlineData("Program.<Main>$(class System.String[])", false, "Program.Main")]
    [InlineData("N.C+<LoadAsync>d__3.MoveNext()", true, "C.LoadAsync (async)")]
    [InlineData("N.C+<Items>d__4.MoveNext()", false, "C.Items (iterator)")]
    [InlineData("N.C.<Run>g__Local|2_0(int32)", false, "C.Run › Local (local function)")]
    [InlineData("System.Collections.Generic.List`1[System.__Canon].ForEach(class System.Action`1<!0>)", false, "List<T>.ForEach")]
    [InlineData("N.C..ctor()", false, "C..ctor")]
    public void Method_names_are_friendly(string raw, bool isAsync, string expected) =>
        Assert.Equal(expected, MethodNames.Friendly(raw, isAsync).Name);

    [Fact]
    public void Ui_thread_is_detected()
    {
        var ui = _b.Stack([_b.Method(new("App.P.Click()", "App")), _b.Method(new("System.Windows.Threading.Dispatcher.PushFrame()", "WindowsBase"))]);
        _b.Add(1, 0, false, ui);
        var row = Assert.Single(Query(Build(), "cpu.threads").Rows.Cast<ThreadRow>());
        Assert.Equal((true, "high"), (row.IsUi, row.UiConfidence));
    }
}

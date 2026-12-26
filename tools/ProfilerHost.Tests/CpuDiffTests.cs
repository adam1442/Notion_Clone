using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Symbols;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>`cpu.diff` maths with hand-made recordings: every expected number is exact (1 sample = 1 ms).</summary>
public sealed class CpuDiffTests : IDisposable
{
    private readonly List<string> _files = [];
    private readonly SymbolResolver _symbols = new();

    public void Dispose()
    {
        _symbols.Dispose();
        foreach (var f in _files) File.Delete(f);
    }

    /// <summary>Samples of Main→method, one per millisecond, in the given order.</summary>
    private CpuViews Recording(params (string Method, int Samples)[] work)
    {
        var path = Path.Combine(Path.GetTempPath(), "kk-diff-" + Guid.NewGuid().ToString("n") + ".kca");
        _files.Add(path);
        var b = new CpuCacheBuilder();
        StackRef Stack(string leaf) => b.Stack(
            new[] { leaf, "App.P.Main()" }.Select(n => b.Method(new RawMethod(n, "App"))).ToArray());
        var t = 0;
        foreach (var (method, samples) in work)
        {
            var stack = Stack(method);
            for (var i = 0; i < samples; i++) b.Add(1, t++, false, stack);
        }
        b.Write(path, 1000, 0, 0, 0);
        return new CpuViews(CpuData.TryLoad(path)!, _symbols);
    }

    private static List<DiffRow> Diff(CpuViews before, CpuViews now, QueryParams? q = null)
    {
        var p = q ?? new();
        var (b, bUs, _) = before.Shares(p, default);
        var (n, nUs, _) = now.Shares(p, default);
        return CpuDiff.Compute(b, bUs, n, nUs);
    }

    private static DiffRow Row(List<DiffRow> rows, string name) => rows.Single(r => r.Method.Name == name);

    [Fact]
    public void Sign_and_size_of_the_change_are_in_percentage_points_of_each_recording()
    {
        var before = Recording(("App.P.Heavy()", 70), ("App.P.Light()", 20), ("App.P.Gone()", 10));
        var now = Recording(("App.P.Heavy()", 40), ("App.P.Light()", 45), ("App.P.New()", 15));
        var rows = Diff(before, now);

        Assert.Equal((70.0, 40.0, -30.0), (Row(rows, "P.Heavy").SelfPercentBefore, Row(rows, "P.Heavy").SelfPercentNow, Row(rows, "P.Heavy").DeltaSelfPercent));
        Assert.Equal(25.0, Row(rows, "P.Light").DeltaSelfPercent);
        Assert.Equal(("onlyNow", 15.0), (Row(rows, "P.New").Status, Row(rows, "P.New").DeltaSelfPercent));
        Assert.Equal(("onlyBefore", -10.0), (Row(rows, "P.Gone").Status, Row(rows, "P.Gone").DeltaSelfPercent));
        Assert.Equal(("both", 0.0, 0.0), (Row(rows, "P.Main").Status, Row(rows, "P.Main").DeltaSelfPercent, Row(rows, "P.Main").DeltaTotalPercent));
        Assert.Equal(["P.Heavy", "P.Light", "P.New", "P.Gone", "P.Main"], rows.Select(r => r.Method.Name));
        Assert.Equal((70.0, 40.0), (Row(rows, "P.Heavy").SelfMsBefore, Row(rows, "P.Heavy").SelfMsNow));
    }

    [Fact]
    public void Recordings_of_different_length_stay_comparable()
    {
        // Same 60/40 split, but the second recording is three times longer: nothing changed.
        var before = Recording(("App.P.A()", 60), ("App.P.B()", 40));
        var now = Recording(("App.P.A()", 180), ("App.P.B()", 120));
        Assert.All(Diff(before, now), r => Assert.Equal(0.0, r.DeltaSelfPercent));
    }

    [Fact]
    public void Identical_recordings_have_no_change()
    {
        var a = Recording(("App.P.A()", 30), ("App.P.B()", 10));
        var b = Recording(("App.P.A()", 30), ("App.P.B()", 10));
        Assert.All(Diff(a, b), r => Assert.Equal((0.0, "both"), (r.DeltaSelfPercent, r.Status)));
    }

    [Fact]
    public void My_code_filter_applies_to_both_sides()
    {
        var path = Path.Combine(Path.GetTempPath(), "kk-diff-" + Guid.NewGuid().ToString("n") + ".kca");
        _files.Add(path);
        var b = new CpuCacheBuilder();
        var stack = b.Stack(new[] { b.Method(new RawMethod("System.Threading.Thread.Sleep()", "System.Private.CoreLib")), b.Method(new RawMethod("App.P.Main()", "App")) });
        for (var i = 0; i < 5; i++) b.Add(1, i, false, stack);
        b.Write(path, 1000, 0, 0, 0);
        var views = new CpuViews(CpuData.TryLoad(path)!, _symbols);
        var rows = Diff(views, views, new() { MyCodeOnly = true });
        Assert.Equal(["P.Main"], rows.Select(r => r.Method.Name));
    }

    [Fact]
    public void Flame_frames_carry_a_colour_category_and_self_time()
    {
        var path = Path.Combine(Path.GetTempPath(), "kk-diff-" + Guid.NewGuid().ToString("n") + ".kca");
        _files.Add(path);
        var b = new CpuCacheBuilder();
        var stack = b.Stack(new[] { b.Method(new RawMethod("System.Linq.Enumerable.Sum()", "System.Linq")), b.Method(new RawMethod("App.P.Main()", "App")) });
        for (var i = 0; i < 10; i++) b.Add(1, i, false, stack);
        b.Write(path, 1000, 0, 0, 0);
        var views = new CpuViews(CpuData.TryLoad(path)!, _symbols);
        var rows = views.Query(new QueryParams { View = "cpu.flame" }, default).Rows.Cast<FlameRow>().OrderBy(r => r.Depth).ToArray();
        Assert.Equal(["user", "framework"], rows.Select(r => r.Category));
        Assert.Equal((0.0, 10.0), (rows[0].SelfMs, rows[1].SelfMs));
    }
}

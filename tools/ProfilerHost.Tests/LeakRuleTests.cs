using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Heap.Leaks;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>Every heuristic: the pattern fires, and the closest harmless shape does not.</summary>
public sealed class LeakRuleTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("kk-rules-").FullName;
    private int _files;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private IReadOnlyList<HeapFinding> Findings(FakeHeap heap, FakeHeap? baseline = null)
    {
        using var older = baseline?.Open(_dir, "h" + _files++);
        using var view = heap.Open(_dir, "h" + _files++);
        return view.Findings(older, new HeapParams()).Findings;
    }

    private static HeapFinding Only(IReadOnlyList<HeapFinding> findings, string rule) => Assert.Single(findings, f => f.RuleId == rule);

    [Fact]
    public void Event_handler_rule_flags_closed_windows_and_many_subscribers_only()
    {
        var closed = Only(Findings(FakeHeap.StaticEvent(20, "App.LeakyWindow", FakeHeap.WindowBases, disposed: 1)), "wpf.event-handler");
        Assert.Equal(("high", "high", true, "App.LeakyWindow"), (closed.Severity, closed.Confidence, closed.Suspected, closed.SourceHint));
        Assert.Equal(20, closed.Evidence[0].Count);
        Assert.Contains("static event `Publisher.Changed`", closed.Evidence[0].Path[0]);
        Assert.Contains("-=", closed.CodeExample);
        Assert.StartsWith("Suspected", closed.Title);
        Assert.Equal("medium", Only(Findings(FakeHeap.StaticEvent(500)), "wpf.event-handler").Confidence);
        // Harmless: one open window, and a handful of plain subscribers.
        Assert.DoesNotContain(Findings(FakeHeap.StaticEvent(1, "App.MainWindow", FakeHeap.WindowBases, disposed: 0)), f => f.RuleId.StartsWith("wpf."));
        Assert.Empty(Findings(FakeHeap.StaticEvent(3)));
    }

    [Fact]
    public void A_view_that_subscribes_to_its_own_child_is_not_a_leak()
    {
        var h = new FakeHeap();
        var window = h.New("App.MainWindow", 200, FakeHeap.WindowBases).Set("_disposed", 0L);
        var panel = h.New("App.SidePanel", 100, ["System.Windows.Controls.UserControl"]);
        var button = h.New("System.Windows.Controls.Button").Set("Click", h.Delegate(panel));
        window.Set("button", button);
        h.Root(window, KRootKind.Static, "App.Program.main");
        Assert.DoesNotContain(Findings(h), f => f.RuleId == "wpf.event-handler");
    }

    [Fact]
    public void Timer_rule_follows_the_timer_to_the_view_model()
    {
        var h = new FakeHeap();
        var timers = Enumerable.Range(0, 2).Select(_ =>
        {
            var vm = h.New("App.ClockViewModel");
            return h.New("System.Windows.Threading.DispatcherTimer").Set("Tick", h.Delegate(vm));
        }).ToList();
        h.Root(h.List("System.Windows.Threading.DispatcherTimer", timers), KRootKind.Static, "System.Windows.Threading.Dispatcher._timers");
        var findings = Findings(h);
        var finding = Only(findings, "wpf.timer");
        Assert.Equal(("App.ClockViewModel", 2L), (finding.SourceHint, finding.Evidence[0].Count));
        Assert.Contains(finding.Evidence[0].Path, s => s.Contains("`DispatcherTimer`"));
        Assert.DoesNotContain(findings, f => f.RuleId == "wpf.event-handler"); // one cause, one finding
    }

    [Fact]
    public void Static_reference_rule_covers_views_and_db_contexts()
    {
        var h = new FakeHeap();
        h.Root(h.List("App.ReportPage", [h.New("App.ReportPage", 100, ["System.Windows.Controls.Page"])]), KRootKind.Static, "App.Cache.pages");
        h.Root(h.New("App.ShopContext", 100, ["Microsoft.EntityFrameworkCore.DbContext"]), KRootKind.Static, "App.Db.context");
        h.Root(h.New("App.SettingsViewModel"), KRootKind.Static, "App.Services.settings");
        var findings = Findings(h).Where(f => f.RuleId == "wpf.static-reference").ToDictionary(f => f.SourceHint!);
        Assert.Equal(("warning", "medium"), (findings["App.ReportPage"].Severity, findings["App.ReportPage"].Confidence));
        Assert.Contains("DbContext", findings["App.ShopContext"].WhyItMatters);
        Assert.Equal(("info", "low"), (findings["App.SettingsViewModel"].Severity, findings["App.SettingsViewModel"].Confidence));
    }

    private static FakeHeap Windows(int closed, int open)
    {
        var h = new FakeHeap();
        var all = Enumerable.Range(0, closed + open).Select(i => h.New("App.DetailsWindow", 200, FakeHeap.WindowBases).Set("_disposed", i < closed ? 1L : 0L)).ToList();
        h.Root(h.New("App.Holder").Set("windows", h.List("App.DetailsWindow", all)), KRootKind.StrongHandle, "Strong handle");
        return h;
    }

    [Fact]
    public void Windows_rule_uses_the_closed_flag_or_a_baseline()
    {
        var finding = Only(Findings(Windows(closed: 3, open: 0)), "wpf.windows-not-released");
        Assert.Equal("high", finding.Confidence);
        Assert.Contains("3 `DetailsWindow` objects are still in memory", finding.WhatHappened);
        Assert.Contains("4 more", Only(Findings(Windows(0, 5), Windows(0, 1)), "wpf.windows-not-released").WhatHappened);
        Assert.DoesNotContain(Findings(Windows(0, 2), Windows(0, 2)), f => f.RuleId == "wpf.windows-not-released");
        Assert.DoesNotContain(Findings(Windows(closed: 1, open: 0)), f => f.RuleId == "wpf.windows-not-released");
    }

    [Fact]
    public void Binding_view_collection_image_string_finalizer_and_disposable_rules()
    {
        var h = new FakeHeap();
        var vm = h.New("App.RowViewModel");
        var descriptor = h.New("System.ComponentModel.ReflectPropertyDescriptor", 64, ["System.ComponentModel.PropertyDescriptor"])
            .Set("_valueChangedHandlers", h.Delegate(vm));
        h.Root(descriptor, KRootKind.Static, "System.ComponentModel.TypeDescriptor._cache");

        var rows = Enumerable.Range(0, 1500).Select(_ => h.New("App.Row")).ToList();
        var view = h.New("System.Windows.Data.ListCollectionView", 64, ["System.Windows.Data.CollectionView"]).Set("_list", h.List("App.Row", rows));
        h.Root(view, KRootKind.Static, "App.Views.rows");
        var history = Enumerable.Range(0, 2000).Select(_ => h.New("App.Entry")).ToList();
        h.Root(h.List("App.Entry", history), KRootKind.Static, "App.Log.history");

        var images = Enumerable.Range(0, 25).Select(_ => h.New("System.Windows.Media.Imaging.BitmapImage")).ToList();
        var clients = Enumerable.Range(0, 6).Select(_ => h.New("System.Net.Http.HttpClient")).ToList();
        var texts = Enumerable.Range(0, 2000).Select(_ => { var s = h.New("System.String", 120); s.Text = "Pending approval"; return s; }).ToList();
        h.Root(h.Array("System.Object[]", images.Concat(clients).Concat(texts)), KRootKind.PinnedHandle, "Pinned handle");
        foreach (var o in Enumerable.Range(0, 120).Select(_ => h.New("App.Handle"))) h.Root(o, KRootKind.Finalizer, "waiting for its finalizer");

        var findings = Findings(h);
        Assert.Equal("App.RowViewModel", Only(findings, "wpf.add-value-changed").SourceHint);
        Assert.Equal("App.Row", Only(findings, "wpf.collection-view").SourceHint);
        Assert.Contains(findings, f => f.RuleId == "wpf.large-collection" && f.WhatHappened.Contains("2000 Entry objects"));
        Assert.Equal(25, Only(findings, "wpf.large-images").Evidence[0].Count);
        Assert.Equal("\"Pending approval\"", Only(findings, "dotnet.duplicate-strings").Evidence[0].Detail);
        Assert.Equal(120, Only(findings, "dotnet.finalizer-backlog").Evidence[0].Count);
        Assert.Contains("HttpClient", Only(findings, "dotnet.disposables").Title);
        Assert.All(findings, f => Assert.True(f.Suspected && f.FalsePositives.Length > 0 && f.HowToFix.Length > 0 && f.CodeExample.Length > 0));
    }

    private static SnapshotTotals Totals(params (string Type, long Count, long Bytes)[] rows) =>
        new(rows.ToDictionary(r => (r.Type, "App"), r => (r.Count, r.Bytes)));

    [Fact]
    public void Growth_must_happen_in_every_step_and_above_the_thresholds()
    {
        var found = LeakDetector.Find(
        [
            Totals(("App.Leak", 100, 3200), ("App.Stable", 50, 5000), ("App.Noisy", 100, 4000), ("App.Tiny", 1, 24), ("System.String", 10, 500), ("App.Big", 1, 2_000_000)),
            Totals(("App.Leak", 200, 6400), ("App.Stable", 50, 5000), ("App.Noisy", 90, 3600), ("App.Tiny", 2, 48), ("System.String", 500, 25_000), ("App.Big", 2, 4_000_000)),
            Totals(("App.Leak", 300, 9600), ("App.Stable", 50, 5000), ("App.Noisy", 900, 36_000), ("App.Tiny", 3, 72), ("System.String", 900, 45_000), ("App.Big", 3, 6_000_000)),
        ], 10, 4096, null);
        Assert.Equal(["App.Big", "App.Leak", "System.String"], found.Select(g => g.Type));
        Assert.Equal(("high", 200L, 6400L), (found[1].Confidence, found[1].GrowthCount, found[1].GrowthBytes));
        Assert.Equal("low", found[2].Confidence);
        var two = LeakDetector.Find([Totals(("App.Leak", 0, 0)), Totals(("App.Leak", 1000, 32_000))], 10, 4096, null);
        Assert.Equal("medium", Assert.Single(two).Confidence);
    }
}

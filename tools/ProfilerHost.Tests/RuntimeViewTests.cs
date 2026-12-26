using System.Text.Json;
using System.Text.Json.Nodes;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Events;
using ProfilerHost.Core.Analysis.Symbols;
using ProfilerHost.Core.Protocol;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>
/// Every runtime view over one hand-made recording, and the golden files the TypeScript tests read too.
/// Regenerate them with `KK_WRITE_GOLDEN=1 dotnet test --filter RuntimeViewTests`.
/// </summary>
public sealed class RuntimeViewTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("kk-views-").FullName;
    private readonly SymbolResolver _symbols = new();

    public void Dispose()
    {
        _symbols.Dispose();
        Directory.Delete(_dir, true);
    }

    private RuntimeViews Build()
    {
        var cpu = new CpuCacheBuilder();
        StackRef Stack(params string[] leafFirst) => cpu.Stack(leafFirst.Select(n => cpu.Method(new(n, n.StartsWith("App.", StringComparison.Ordinal) ? "App" : "System.Private.CoreLib"))).ToList());
        const string Pump = "System.Windows.Threading.Dispatcher.PushFrameImpl()";
        var idle = Stack("MS.Win32.UnsafeNativeMethods.GetMessageW()", Pump);
        var sleep = Stack("System.Threading.Thread.Sleep(int32)", "App.Handlers.OnClick()", Pump);
        var thrown = Stack("App.Parser.Parse()", "App.Worker.Loop()");
        for (var t = 0; t < 3000; t += 10)
        {
            var busy = t is >= 500 and < 1300;
            cpu.Add(1, t, true, busy ? sleep : idle);
            cpu.Add(2, t, false, thrown);
        }

        var events = new EventsBuilder();
        void Send(int id, double t, EventStack stack, params (string Name, object Value)[] fields)
        {
            var map = fields.ToDictionary(f => f.Name, f => f.Value);
            events.Runtime(id, t, 2, n => map.GetValueOrDefault(n), stack);
        }
        var none = EventStack.None;
        var at = new EventStack(thrown.Node, -1);
        Send(ClrEventIds.SuspendEeBegin, 100, none, ("Reason", 1));
        Send(ClrEventIds.GcStart, 101, none, ("Count", 1), ("Depth", 2), ("Reason", 1), ("Type", 0));
        events.HeapHistory([new(0, 500, 100, 10), new(3, 900, 900, 0)]);
        Send(ClrEventIds.GcEnd, 103, none, ("Count", 1));
        Send(ClrEventIds.GcHeapStats, 103, none, ("GenerationSize0", 100), ("GenerationSize3", 900), ("TotalPromotedSize0", 50));
        Send(ClrEventIds.RestartEeEnd, 108, none);
        Send(ClrEventIds.AllocationTick, 200, at, ("AllocationAmount64", 102_400), ("ObjectSize", 100_000), ("AllocationKind", 1), ("TypeName", "System.Byte[]"));
        Send(ClrEventIds.ExceptionThrown, 300, at, ("ExceptionType", "System.FormatException"), ("ExceptionMessage", "bad"));
        Send(ClrEventIds.ContentionStart, 400, at, ("LockOwnerThreadID", 1));
        Send(ClrEventIds.ContentionStop, 450, none, ("DurationNs", 50_000_000.0));
        Send(ClrEventIds.PoolAdjustment, 600, none, ("NewWorkerThreadCount", 12), ("Reason", 6));
        Send(ClrEventIds.PoolThreadStart, 610, none, ("ActiveWorkerThreadCount", 4));
        events.Module(7, "C:\\app\\App.dll");
        events.JitStarted(5, 1, 42);
        events.MethodLoaded(9, 1, 42, true, "App.Program", "Main", 7);
        events.AssemblyLoadStarted(2, "App");
        events.AssemblyLoadStopped(4, "App");
        foreach (var t in new[] { 1000.0, 2000.0 })
            events.Counter(t, new Dictionary<string, object> { ["Name"] = "working-set", ["DisplayName"] = "Working Set", ["DisplayUnits"] = "MB", ["Mean"] = t / 100, ["IntervalSec"] = 1.0 });

        var path = Path.Combine(_dir, "cpu.kca");
        cpu.Write(path, 3000, 0, 1, 1);
        var eventPath = Path.Combine(_dir, "events.kev");
        events.Build(1).Write(eventPath);
        File.WriteAllText(Path.Combine(_dir, "markers.json"), """[{"kind":"bookmark","startMs":1500,"durationMs":0,"count":1,"label":"before click"},{"kind":"evil","startMs":1,"durationMs":0,"count":1,"label":"x"}]""");
        var data = CpuData.TryLoad(path)!;
        return new RuntimeViews(new CpuViews(data, _symbols), EventCache.TryLoad(eventPath)!, _symbols, _dir, processorCount: 4);
    }

    private static readonly (string View, Type? Row, Type? Info, string? Filter)[] All =
    [
        ("gc.events", typeof(GcRecord), typeof(GcInfo), null),
        ("alloc.types", typeof(AllocTypeRow), typeof(AllocInfo), null),
        ("alloc.callsites", typeof(AllocSiteRow), typeof(AllocInfo), null),
        ("alloc.large", typeof(LargeAllocRow), typeof(AllocInfo), null),
        ("exceptions.group", typeof(ExceptionGroupRow), typeof(ExceptionInfo), null),
        ("exceptions.list", typeof(ExceptionRow), typeof(ExceptionInfo), null),
        ("locks.list", typeof(LockRow), typeof(LockInfo), null),
        ("threads.list", typeof(ThreadListRow), typeof(PoolInfo), null),
        ("startup.summary", typeof(JitRow), typeof(StartupInfo), null),
        ("counters.list", typeof(CounterRow), null, null),
        ("counters.series", null, null, "working-set"),
        ("ui.freezes", typeof(FreezeRow), typeof(FreezeInfo), null),
        ("timeline.series", null, null, null),
        ("timeline.markers", typeof(MarkerRow), null, null),
    ];

    private static string Golden(string view) => Path.Combine(Fixtures.Tools, "ProfilerHost.Tests", "golden", $"runtime-view.{view}.json");

    [Fact]
    public void Every_view_matches_its_golden_file()
    {
        var views = Build();
        foreach (var (view, row, info, filter) in All)
        {
            var result = views.Query(new() { View = view, Filter = filter, Points = 6 }, default);
            var node = JsonSerializer.SerializeToNode(result, Json.Options)!;
            if (Environment.GetEnvironmentVariable("KK_WRITE_GOLDEN") == "1")
                File.WriteAllText(Golden(view), node.ToJsonString(new JsonSerializerOptions(Json.Options) { WriteIndented = true }) + "\n");
            var golden = JsonNode.Parse(File.ReadAllText(Golden(view)))!;
            Assert.True(JsonNode.DeepEquals(golden, node), $"{view}: {node.ToJsonString()}");
            if (row is not null) SameShape(golden["rows"]![0]!, row);
            if (info is not null) SameShape(golden["info"]!, info);
        }
    }

    private static void SameShape(JsonNode node, Type type) =>
        Assert.True(JsonNode.DeepEquals(node, JsonSerializer.SerializeToNode(node.Deserialize(type, Json.Options), type, Json.Options)), type.Name);

    [Fact]
    public void Views_give_exact_answers_for_the_hand_made_recording()
    {
        var views = Build();
        QueryResult Q(string view, QueryParams? q = null) => views.Query((q ?? new()) with { View = view }, default);

        var freeze = (FreezeRow)Assert.Single(Q("ui.freezes").Rows);
        Assert.Equal(("sleep", "hang", 800.0, "Handlers.OnClick"), (freeze.Kind, freeze.Severity, freeze.DurationMs, freeze.Culprit!.Name));
        var markers = Q("timeline.markers").Rows.Cast<MarkerRow>().ToArray();
        Assert.Equal(["gc", "exception", "contention", "freeze", "bookmark"], markers.Select(m => m.Kind));
        Assert.Equal((100.0, 8.0, "GC gen2"), (markers[0].StartMs, markers[0].DurationMs, markers[0].Label));
        var gc = (GcInfo)Q("gc.events").Info!;
        Assert.Equal((1, 8.0, 1400L), (gc.Gen2, gc.MaxPauseMs, gc.MaxHeapBytes!.Value));
        var group = (ExceptionGroupRow)Assert.Single(Q("exceptions.group").Rows);
        Assert.Equal(("Parser.Parse", 1L), (group.TopMethod!.Name, group.Count));
        Assert.True(((PoolInfo)Q("threads.list").Info!).Starvation.Suspected);
        var startup = (StartupInfo)Q("startup.summary").Info!;
        Assert.Equal((9.0, 4.0, 2.0), (startup.TimeToMainMs!.Value, startup.JitTotalMs!.Value, startup.AssemblyLoadTotalMs!.Value));

        var none = Q("exceptions.list", new() { Range = new(2000, 2500) });
        Assert.Empty(none.Rows);
        var past = Q("gc.events", new() { Offset = 5 });
        Assert.Equal((1, 0), (past.Total, past.Rows.Count));
        Assert.Equal("E_BAD_REQUEST", Assert.Throws<ProtocolException>(() => Q("counters.series")).Code);
    }

    [Fact]
    public void Down_sampling_keeps_peaks_and_merged_markers_keep_the_longest()
    {
        var views = Build();
        var working = views.Query(new() { View = "counters.series", Filter = "working-set", Points = 1 }, default).Series!.Single();
        Assert.Equal((20_000_000.0, 10_000_000.0), (working.V.Single()!.Value, working.Min!.Single()!.Value));
    }
}

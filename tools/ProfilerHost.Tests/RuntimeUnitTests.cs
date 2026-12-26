using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Events;
using Xunit;

namespace ProfilerHost.Tests;

/// <summary>Hand-made events and samples with exact expectations.</summary>
public sealed class RuntimeUnitTests
{
    private static Func<string, object?> Fields(params (string Name, object Value)[] fields)
    {
        var map = fields.ToDictionary(f => f.Name, f => f.Value);
        return n => map.GetValueOrDefault(n);
    }

    private static void Send(EventsBuilder b, int id, double t, params (string, object)[] fields) => b.Runtime(id, t, 1, Fields(fields), EventStack.None);

    [Fact]
    public void A_blocking_GC_pause_is_suspend_to_restart_and_longer_than_nothing_else()
    {
        var b = new EventsBuilder();
        Send(b, ClrEventIds.SuspendEeBegin, 10, ("Reason", 1));
        // The sampler's restart on another thread does not end the GC's suspension.
        b.Runtime(ClrEventIds.RestartEeEnd, 10.5, 2, Fields(), EventStack.None);
        Send(b, ClrEventIds.GcStart, 11, ("Count", 1), ("Depth", 2), ("Reason", 1), ("Type", 0));
        Send(b, ClrEventIds.GcEnd, 14, ("Count", 1));
        Send(b, ClrEventIds.GcHeapStats, 14.5, ("GenerationSize0", 10UL), ("GenerationSize3", 100UL), ("TotalPromotedSize0", 5UL));
        Send(b, ClrEventIds.RestartEeEnd, 16);
        // A suspension for something else is not a GC pause.
        Send(b, ClrEventIds.SuspendEeBegin, 20, ("Reason", 3));
        Send(b, ClrEventIds.RestartEeEnd, 25);

        var cache = b.Build(0);
        var gc = Assert.Single(cache.Header.Gcs);
        Assert.Equal((2, "Induced", "blocking", 6.0, 3.0), (gc.Generation, gc.Reason, gc.Type, gc.PauseMs, gc.DurationMs));
        Assert.Equal((110L, 5L, 100L), (gc.HeapAfterBytes!.Value, gc.PromotedBytes!.Value, gc.SizeAfter![3]));
        Assert.Single(cache.Header.Pauses);
    }

    [Fact]
    public void A_background_GC_pauses_twice_and_runs_much_longer_than_it_pauses()
    {
        var b = new EventsBuilder();
        Send(b, ClrEventIds.SuspendEeBegin, 0, ("Reason", 1));
        Send(b, ClrEventIds.GcStart, 1, ("Count", 7), ("Depth", 2), ("Type", 1));
        Send(b, ClrEventIds.RestartEeEnd, 2);
        // A foreground GC during the background one.
        Send(b, ClrEventIds.SuspendEeBegin, 10, ("Reason", 1));
        Send(b, ClrEventIds.GcStart, 10, ("Count", 8), ("Depth", 0), ("Type", 2));
        Send(b, ClrEventIds.GcEnd, 11, ("Count", 8));
        Send(b, ClrEventIds.RestartEeEnd, 13);
        Send(b, ClrEventIds.SuspendEeBegin, 50, ("Reason", 6));
        Send(b, ClrEventIds.RestartEeEnd, 51);
        Send(b, ClrEventIds.GcEnd, 101, ("Count", 7));

        var gcs = b.Build(0).Header.Gcs;
        Assert.Equal(("background", 3.0, 100.0), (gcs[0].Type, gcs[0].PauseMs, gcs[0].DurationMs));
        Assert.Equal(("foreground", 3.0), (gcs[1].Type, gcs[1].PauseMs));
    }

    [Fact]
    public void Missing_and_unexpected_fields_are_tolerated()
    {
        var b = new EventsBuilder();
        foreach (var id in new[] { 1, 2, 3, 4, 9, 10, 50, 55, 80, 81, 91, 204, 205, 303, 9999 }) Send(b, id, 1);
        Send(b, ClrEventIds.GcStart, 2, ("Count", "not a number"), ("Depth", new object()));
        Send(b, ClrEventIds.ContentionStart, 3);
        Send(b, ClrEventIds.ContentionStop, 8); // no DurationNs before .NET Core 3: stop − start
        b.Counter(1, new Dictionary<string, object> { ["Name"] = "x" });
        var cache = b.Build(0);
        Assert.Equal(1, cache.Header.ExceptionTotal);
        Assert.Equal("?", cache.Text(cache.Exceptions[0].Type));
        Assert.Equal(5.0, cache.Contentions[^1].DurationMs);
        Assert.Equal(0, cache.Contentions[^1].OwnerThreadId);
        Assert.Empty(cache.Header.Counters);
    }

    [Fact]
    public void Sampled_allocations_are_scaled_by_their_probability_and_replace_ticks()
    {
        var b = new EventsBuilder();
        Send(b, ClrEventIds.AllocationTick, 1, ("AllocationAmount64", 100_000UL), ("ObjectSize", 50UL), ("TypeName", "A"));
        var small = new EventsBuilder();
        Send(small, ClrEventIds.AllocationTick, 1, ("AllocationAmount64", 100_000UL), ("ObjectSize", 50UL), ("TypeName", "A"));
        var tick = Assert.Single(small.Build(0).Allocations);
        Assert.Equal((100_000.0, 2000.0), (tick.Bytes, tick.Count));

        Send(b, ClrEventIds.AllocationSampled, 2, ("ObjectSize", 32UL), ("TypeName", "B"));
        var cache = b.Build(0);
        Assert.Equal("allocationSampled", cache.Header.AllocationSource);
        var sample = Assert.Single(cache.Allocations);
        Assert.InRange(sample.Bytes, 102_400, 102_450); // ≈ one mean interval for a tiny object
        Assert.InRange(sample.Count, 3195, 3205);
    }

    [Theory]
    [InlineData(4)]
    [InlineData(8)]
    public void AllocationSampled_payload_is_read_by_hand(int pointer)
    {
        using var data = new MemoryStream();
        using var w = new BinaryWriter(data);
        w.Write(1u);
        w.Write((ushort)0);
        w.Write(new byte[pointer]);
        w.Write(System.Text.Encoding.Unicode.GetBytes("Demo.Ünï\0"));
        w.Write(new byte[pointer]);
        w.Write(96UL);
        w.Write(3UL);
        var f = TraceReader.AllocationSampledFields(data.ToArray(), pointer);
        Assert.Equal(("Demo.Ünï", 96UL, 1u), ((string)f["TypeName"], (ulong)f["ObjectSize"], (uint)f["AllocationKind"]));
        Assert.Empty(TraceReader.AllocationSampledFields([1, 2], pointer));
    }

    // ---- freeze detector

    private const string Pump = "System.Windows.Threading.Dispatcher.PushFrameImpl";
    private static readonly Frame[] Idle = [new(1, "MS.Win32.UnsafeNativeMethods.GetMessageW", false), new(2, Pump, false)];

    private static readonly Dictionary<int, Frame[]> Stacks = new()
    {
        [0] = Idle,
        [1] = [new(3, "System.Threading.Thread.Sleep", false), new(10, "App.Handlers.OnClick", true), new(2, Pump, false)],
        [2] = [new(4, "System.Threading.Monitor.Wait", false), new(5, "System.Threading.Tasks.Task.Wait", false), new(11, "App.Vm.Load", true), new(2, Pump, false)],
        [3] = [new(12, "App.Math.Crunch", true), new(2, Pump, false)],
        [4] = [new(13, "App.Program.Main", true)],
        [5] = [new(6, "System.IO.RandomAccess.ReadAtOffset", false), new(14, "App.Files.Load", true), new(2, Pump, false)],
    };

    /// <summary>One sample every 10 ms; each (node, count) is a stretch.</summary>
    private static FreezeResult Run(double threshold = 100, FreezeWindow[]? gc = null, FreezeWindow[]? locks = null, params (int Node, int Count)[] stretches)
    {
        var samples = new List<FreezeSample>();
        foreach (var (node, count) in stretches)
            for (var i = 0; i < count; i++)
                samples.Add(new(samples.Count * 10, node, node == 3, false));
        return FreezeDetector.Detect(samples, n => Stacks[n], 10, gc ?? [], locks ?? [], true, samples.Count * 10 + 1000, threshold);
    }

    [Fact]
    public void Freezes_are_found_timed_classified_and_blamed()
    {
        var result = Run(stretches: [(0, 10), (1, 80), (0, 5), (2, 20), (0, 5), (3, 30), (0, 5), (5, 12), (0, 5)]);
        Assert.Equal(new[] { "sleep", "syncOverAsync", "busy", "syncIo" }, result.Freezes.Select(f => f.Kind));
        Assert.Equal(new[] { 800.0, 200, 300, 120 }, result.Freezes.Select(f => f.DurationMs));
        Assert.Equal(new[] { "hang", "freeze", "hang", "freeze" }, result.Freezes.Select(f => f.Severity));
        Assert.Equal(new int?[] { 10, 11, 12, 14 }, result.Freezes.Select(f => f.CulpritMethod));
        Assert.Equal((95.0, 3, "high"), (result.Freezes[0].StartMs, result.Freezes[0].LeafMethod!.Value, result.Freezes[0].Confidence));
    }

    [Fact]
    public void Short_work_startup_and_a_responsive_loop_are_not_freezes()
    {
        var result = Run(stretches: [(4, 40), (0, 10), (3, 8), (0, 1), (3, 8), (0, 10)]);
        Assert.Empty(result.Freezes);
        Assert.Equal(395, result.StartupBusyMs); // the recording starts at 0
        Assert.Equal(new[] { "janky", "janky" }, Run(50, stretches: [(0, 2), (3, 8), (0, 1), (3, 8), (0, 2)]).Freezes.Select(f => f.Severity));
    }

    [Fact]
    public void GC_pauses_and_contention_events_override_frame_names()
    {
        var gc = Run(gc: [new(100, 150)], stretches: [(0, 10), (3, 20), (0, 2)]).Freezes.Single();
        Assert.Equal(("gc", 150.0), (gc.Kind, gc.GcPauseMs));
        var locked = Run(locks: [new(95, 190)], stretches: [(0, 10), (3, 20), (0, 2)]).Freezes.Single();
        Assert.Equal("lock", locked.Kind);
    }

    [Fact]
    public void Modal_dialogs_are_not_freezes_and_waits_without_events_are_locks()
    {
        static Frame F(string key) => new(1, key, false);
        Assert.True(FreezeDetector.IsModalWait([F("MS.Win32.UnsafeNativeMethods.MessageBox")], false));
        Assert.False(FreezeDetector.IsModalWait([new(2, "App.Main.Work", true), F("System.Windows.MessageBox.ShowCore")], false));
        Assert.Equal("lock", FreezeDetector.Classify([F("System.Threading.WaitHandle.WaitOne")], false));
        Assert.Equal("syncOverAsync", FreezeDetector.Classify([F("System.Threading.ManualResetEventSlim.Wait"), F("System.Threading.Tasks.Task.Wait")], false));
    }

    [Fact]
    public void A_hole_in_the_samples_does_not_join_two_stretches_into_one_freeze()
    {
        var samples = Enumerable.Range(0, 60).Select(i => new FreezeSample(i * 10 + (i < 30 ? 0 : 20_000), i < 5 ? 0 : 1, false, false)).ToList();
        var found = FreezeDetector.Detect(samples, n => Stacks[n], 10, [], [], true, 30_000).Freezes;
        Assert.All(found, f => Assert.True(f.DurationMs < 1000));
        var paused = FreezeDetector.Detect(samples, n => Stacks[n], 10, [new(300, 20_000)], [], true, 30_000).Freezes;
        Assert.Contains(paused, f => f.DurationMs > 20_000);
    }

    [Fact]
    public void A_contention_that_never_ends_is_counted_to_the_end_of_the_trace()
    {
        var builder = new EventsBuilder();
        builder.Runtime(ClrEventIds.ContentionStart, 100, 7, _ => null, EventStack.None);
        var wait = Assert.Single(builder.Build(0, 600).Contentions);
        Assert.Equal((500.0, 7), (wait.DurationMs, wait.ThreadId));
    }

    [Fact]
    public void A_hang_that_lasts_until_the_end_is_ongoing()
    {
        var samples = Enumerable.Range(0, 30).Select(i => new FreezeSample(i * 10, i < 5 ? 0 : 1, false, false)).ToList();
        Assert.True(FreezeDetector.Detect(samples, n => Stacks[n], 10, [], [], true, 300).Freezes.Single().Ongoing);
    }
}

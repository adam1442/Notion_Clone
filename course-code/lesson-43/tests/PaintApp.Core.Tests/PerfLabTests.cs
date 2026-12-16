using System.Diagnostics;
using System.Globalization;
using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Display;
using PaintApp.Core.Geometry;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Perf;
using PaintApp.Core.Threading;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 42: the performance lab itself must be correct, otherwise its numbers are decoration. Timings are never asserted tightly; bytes and decisions are.</summary>
public class PerfLabTests
{
    private static readonly MachineInfo Machine = new("TestOS 1", ".NET test", "X64", 8, true, false);

    private sealed class Fake(Action? run = null, long checksum = 0) : IPerfCase
    {
        public int Runs;
        public int Disposed;
        public long Units => 10;
        public string UnitName => "thing";
        public void Run() { Runs++; run?.Invoke(); }
        public long Checksum() => checksum;
        public void Dispose() => Disposed++;
        public static PerfScenario Scenario(string id, Func<ulong, IPerfCase> create) => new(id, "test", id, "42", create);
    }

    private static PerfResult Result(string id, double ms, long bytes) =>
        new(id, "g", id, 1, "u", new PerfSummary(1, ms, ms, ms, ms, ms), bytes, bytes, 0, 0, 0, 0);

    private static PerfBaseline BaselineOf(MachineInfo machine, params (string Id, double Ms, long Bytes)[] rows) =>
        new(PerfBaseline.CurrentSchema, "2026-01-01T00:00:00.0000000Z", machine, 1, [.. rows.Select(r => new BaselineEntry(r.Id, r.Ms, r.Bytes, 1))]);

    // ───────────── statistics ─────────────

    [Fact]
    public void Median_OddEven_AndPercentileIsNearestRank()
    {
        Assert.Equal(3.0, PerfStats.Median([1, 3, 9]));
        Assert.Equal(2.5, PerfStats.Median([1, 2, 3, 100]));
        double[] twenty = [.. Enumerable.Range(1, 20).Select(i => (double)i)];
        Assert.Equal(19.0, PerfStats.Percentile(twenty, 0.95));          // rank ceil(0.95 × 20) = 19
        Assert.Equal(1.0, PerfStats.Percentile(twenty, 0.0));
        Assert.Equal(20.0, PerfStats.Percentile(twenty, 1.0));
        Assert.Equal(5.0, PerfStats.Percentile([5.0], 0.95));
    }

    [Fact]
    public void Stats_RefuseEmptyInputAndBadPercentiles()
    {
        Assert.Throws<ArgumentException>(() => PerfStats.Median([]));
        Assert.Throws<ArgumentException>(() => PerfStats.Summarize([]));
        Assert.Throws<ArgumentOutOfRangeException>(() => PerfStats.Percentile([1.0], 1.01));
        Assert.Throws<ArgumentOutOfRangeException>(() => PerfStats.Percentile([1.0], -0.1));
        Assert.Throws<ArgumentOutOfRangeException>(() => PerfStats.Percentile([1.0], double.NaN));
    }

    [Fact]
    public void Summarize_SortsItsInput_AndOneSlowSampleMovesTheMeanButNotTheMedian()
    {
        PerfSummary s = PerfStats.Summarize([5.0, 1.0, 100.0, 3.0, 2.0]);
        Assert.Equal(1.0, s.Min);
        Assert.Equal(3.0, s.Median);
        Assert.Equal(100.0, s.Max);
        Assert.Equal(100.0, s.P95);
        Assert.Equal(22.2, s.Mean, 6);
        Assert.Equal(5, s.Count);
    }

    // ───────────── runner ─────────────

    [Fact]
    public void Runner_RunsWarmupPlusIterations_DisposesTheCase_AndHandsItTheSeed()
    {
        var fake = new Fake();
        ulong seen = 0;
        var scenario = Fake.Scenario("x", seed => { seen = seed; return fake; });
        PerfResult r = PerfRunner.Measure(scenario, new PerfOptions { WarmupMs = 0, Warmup = 3, Iterations = 5, Seed = 77 });
        Assert.Equal(8, fake.Runs);
        Assert.Equal(1, fake.Disposed);
        Assert.Equal(77UL, seen);
        Assert.Equal(5, r.Time.Count);
        Assert.Equal(10, r.Units);
        Assert.Equal("thing", r.UnitName);
    }

    [Fact]
    public void Runner_WarmupKeepsGoingUntilItHasLastedLongEnough()
    {
        var fake = new Fake(run: () => Thread.Sleep(5));
        PerfRunner.Measure(Fake.Scenario("warm", _ => fake), new PerfOptions { Warmup = 1, WarmupMs = 150, Iterations = 2 });
        int warmupRuns = fake.Runs - 2;
        Assert.InRange(warmupRuns, 15, PerfOptions.MaxWarmupRuns);        // 150 ms at ≥ 5 ms a run: far more than the single run the count asks for
    }

    [Fact]
    public void Runner_WarmupHasASafetyStop_ForARunThatTakesNoTime()
    {
        var fake = new Fake();
        PerfRunner.Measure(Fake.Scenario("instant", _ => fake), new PerfOptions { Warmup = 0, WarmupMs = 60_000, Iterations = 1 });
        Assert.Equal(PerfOptions.MaxWarmupRuns + 1, fake.Runs);
    }

    [Fact]
    public void Runner_DoesNotTimeTheSetup()
    {
        var scenario = Fake.Scenario("slow-setup", _ =>
        {
            Thread.Sleep(150);
            return new Fake();
        });
        PerfResult r = PerfRunner.Measure(scenario, new PerfOptions { WarmupMs = 0, Warmup = 1, Iterations = 3 });
        Assert.True(r.Time.Max < 100, $"the 150 ms of setup leaked into a measured run: {r.Time.Max} ms");
    }

    [Fact]
    public void Runner_TimesTheRunWithTheWallClock()
    {
        var scenario = Fake.Scenario("sleep", _ => new Fake(run: () => Thread.Sleep(30)));
        PerfResult r = PerfRunner.Measure(scenario, new PerfOptions { WarmupMs = 0, Warmup = 0, Iterations = 3 });
        Assert.InRange(r.Time.Median, 25.0, 2000.0);
    }

    private static byte[]? _sink;

    [Fact]
    public void Runner_SeesTheBytesOfAKnownAllocation_AndAlmostNothingForAnEmptyRun()
    {
        var allocating = Fake.Scenario("alloc", _ => new Fake(run: () => _sink = new byte[100_000]));
        PerfResult a = PerfRunner.Measure(allocating, new PerfOptions { WarmupMs = 0, Warmup = 2, Iterations = 5 });
        Assert.InRange(a.BytesPerRun, 100_000, 110_000);

        var quiet = Fake.Scenario("quiet", _ => new Fake());
        PerfResult q = PerfRunner.Measure(quiet, new PerfOptions { WarmupMs = 0, Warmup = 2, Iterations = 5 });
        Assert.InRange(q.BytesPerRun, 0, 2_048);
    }

    [Fact]
    public void Runner_ReportsTheLargestRunSeparately_FromTheMedian()
    {
        int call = 0;
        var scenario = Fake.Scenario("first-grows", _ => new Fake(run: () =>
        {
            call++;
            _sink = new byte[call == 1 ? 400_000 : 10_000];
        }));
        PerfResult r = PerfRunner.Measure(scenario, new PerfOptions { WarmupMs = 0, Warmup = 0, Iterations = 5 });
        Assert.InRange(r.BytesPerRun, 10_000, 20_000);
        Assert.InRange(r.MaxBytesPerRun, 400_000, 420_000);
    }

    [Fact]
    public void Runner_CancelsBetweenRuns_AndStillDisposesTheCase()
    {
        var fake = new Fake();
        using var cts = new CancellationTokenSource();
        fake = new Fake(run: () => cts.Cancel());
        var scenario = Fake.Scenario("cancel", _ => fake);
        Assert.Throws<OperationCanceledException>(() => PerfRunner.Measure(scenario, new PerfOptions { WarmupMs = 0, Warmup = 0, Iterations = 10 }, cts.Token));
        Assert.Equal(1, fake.Runs);
        Assert.Equal(1, fake.Disposed);
    }

    [Fact]
    public void Runner_RefusesNonsenseOptions_AndMeasureAllKeepsTheOrder()
    {
        PerfScenario s = Fake.Scenario("a", _ => new Fake());
        Assert.Throws<ArgumentOutOfRangeException>(() => PerfRunner.Measure(s, new PerfOptions { WarmupMs = 0, Iterations = 0 }));
        Assert.Throws<ArgumentOutOfRangeException>(() => PerfRunner.Measure(s, new PerfOptions { WarmupMs = 0, Warmup = -1 }));
        var messages = new List<string>();
        IReadOnlyList<PerfResult> all = PerfRunner.MeasureAll(
            [Fake.Scenario("one", _ => new Fake()), Fake.Scenario("two", _ => new Fake())],
            new PerfOptions { WarmupMs = 0, Warmup = 0, Iterations = 1 }, new Progress<string>(messages.Add));
        Assert.Equal(["one", "two"], all.Select(r => r.Id));
    }

    // ───────────── catalog ─────────────

    [Fact]
    public void Catalog_HasUniqueIds_AndTheBrushCostMatrixRows()
    {
        Assert.Equal(PerfCatalog.All.Count, PerfCatalog.All.Select(s => s.Id).Distinct().Count());
        string[] expected =
        [
            "brush.baseline", "brush.shape-dynamics", "brush.scatter", "brush.transfer", "brush.color",
            "brush.texture", "brush.dual", "brush.noise", "brush.wet-edges", "brush.all",
        ];
        foreach (string id in expected) Assert.Equal("brush", PerfCatalog.Find(id).Group);
        Assert.Throws<KeyNotFoundException>(() => PerfCatalog.Find("brush.nope"));
    }

    [Fact]
    public void Catalog_EveryScenarioIsRepeatable_SameSeedSameResult()
    {
        foreach (PerfScenario scenario in PerfCatalog.All)
        {
            long a, b;
            using (IPerfCase one = scenario.Create(1)) a = one.Checksum();
            using (IPerfCase two = scenario.Create(1)) b = two.Checksum();
            Assert.True(a == b, $"{scenario.Id}: seed 1 gave two different results");
        }
    }

    [Fact]
    public void Catalog_ADifferentSeedChangesTheWork()
    {
        foreach (PerfScenario scenario in PerfCatalog.All.Where(s => s.Id is "brush.baseline" or "brush.scatter" or "surface.tiled-write-read" or "file.paintdoc-sparse"))
        {
            long a, b;
            using (IPerfCase one = scenario.Create(1)) a = one.Checksum();
            using (IPerfCase two = scenario.Create(2)) b = two.Checksum();
            Assert.True(a != b, $"{scenario.Id}: seeds 1 and 2 did identical work");
        }
    }

    [Fact]
    public void Catalog_RunsLeaveTheWorldAsTheyFoundIt_SoTheTenthRunEqualsTheFirst()
    {
        using IPerfCase c = PerfCatalog.Find("brush.scatter").Create(3);
        long first = c.Checksum();
        for (int i = 0; i < 5; i++) c.Run();
        Assert.Equal(first, c.Checksum());
    }

    [Fact]
    public void Catalog_ANewScenarioNeedsNoChangeAnywhereElse()
    {
        PerfScenario mine = Fake.Scenario("mine.sleepy", _ => new Fake(run: () => Thread.Sleep(1)));
        IReadOnlyList<PerfScenario> all = PerfCatalog.With(mine);
        Assert.Equal(PerfCatalog.All.Count + 1, all.Count);
        PerfResult r = PerfRunner.Measure(all[^1], new PerfOptions { WarmupMs = 0, Warmup = 0, Iterations = 2 });
        Assert.Equal("mine.sleepy", r.Id);
        string text = PerfReport.ToText([r], Machine);
        Assert.Contains("mine.sleepy", text);
    }

    [Fact]
    public void CostMatrix_EveryGroupDoesRealWork_AndSwitchingOnAGroupChangesThePixels()
    {
        long baseline;
        using (IPerfCase c = PerfCatalog.Find("brush.baseline").Create(1)) baseline = c.Checksum();
        foreach (PerfScenario scenario in PerfCatalog.All.Where(s => s.Group == "brush" && s.Id is not ("brush.baseline" or "brush.diameter-500")))
        {
            using IPerfCase c = scenario.Create(1);
            Assert.True(c.Checksum() != baseline, $"{scenario.Id} paints the same pixels as the plain brush: the group was not really switched on");
            Assert.True(c.Units > 0);
        }
    }

    [Fact]
    public void Phases_SayWhereAStrokeSpendsItsBytes_AndLeaveTheWorldAsTheyFoundIt()
    {
        using IPerfCase c = PerfCatalog.Find("brush.baseline").Create(1);
        long before = c.Checksum();
        IReadOnlyList<PhaseCost> phases = Assert.IsAssignableFrom<IPhasedPerfCase>(c).Phases();
        Assert.Equal(["Begin", "Extend", "End", "Undo"], phases.Select(p => p.Phase));
        Assert.All(phases, p => Assert.True(p.Ms >= 0));
        PhaseCost end = phases.Single(p => p.Phase == "End"), extend = phases.Single(p => p.Phase == "Extend");
        Assert.True(end.Bytes > extend.Bytes, "the commit in End is where a plain stroke allocates");
        Assert.True(phases.Single(p => p.Phase == "Undo").Bytes < 4096, "Undo puts bytes back; it must not allocate more");
        Assert.Equal(before, c.Checksum());
        Assert.False(PerfCatalog.Find("surface.tiled-write-read").Create(1) is IPhasedPerfCase);
    }

    // ───────────── budgets ─────────────

    [Fact]
    public void Budget_FindsAViolation_AndIgnoresWhatItDoesNotKnow()
    {
        AllocationBudget[] budgets = [new("a", 1000, "x"), new("b", 1000, "y")];
        IReadOnlyList<BudgetViolation> v = PerfBudgets.Check([Result("a", 1, 1001), Result("b", 1, 1000), Result("c", 1, 999_999)], budgets);
        BudgetViolation only = Assert.Single(v);
        Assert.Equal("a", only.Id);
        Assert.Equal(1001, only.Actual);
        Assert.Empty(PerfBudgets.Check([Result("z", 1, 5)], budgets));
    }

    [Fact]
    public void Budget_TheRealBrushStrokesStayInsideTheirAllocationBudgets()
    {
        PerfScenario[] budgeted = [.. PerfCatalog.All.Where(s => PerfBudgets.Default.Any(b => b.Id == s.Id))];
        Assert.Equal(PerfBudgets.Default.Count, budgeted.Length);               // a budget for a scenario that no longer exists is a stale budget
        IReadOnlyList<PerfResult> results = PerfRunner.MeasureAll(budgeted, new PerfOptions { WarmupMs = 0, Warmup = 2, Iterations = 3 });
        IReadOnlyList<BudgetViolation> violations = PerfBudgets.Check(results, PerfBudgets.Default);
        Assert.True(violations.Count == 0, string.Join("; ", violations.Select(v => $"{v.Id}: {v.Actual} > {v.Max}")));
    }

    [Fact]
    public void Allocation_IsTheSameOnEveryRepeat_ThatIsWhyItCanBeAsserted()
    {
        PerfScenario s = PerfCatalog.Find("brush.scatter");
        PerfResult a = PerfRunner.Measure(s, new PerfOptions { WarmupMs = 0, Warmup = 2, Iterations = 3 });
        PerfResult b = PerfRunner.Measure(s, new PerfOptions { WarmupMs = 0, Warmup = 2, Iterations = 3 });
        Assert.InRange(b.BytesPerRun, a.BytesPerRun * 0.9, a.BytesPerRun * 1.1 + 4096);
    }

    // ───────────── baseline file ─────────────

    [Fact]
    public void Baseline_RoundTripsThroughJson()
    {
        PerfBaseline b = PerfBaseline.From([Result("a", 1.5, 2048), Result("b", 0.25, 0)], Machine, 9, new DateTimeOffset(2026, 3, 4, 5, 6, 7, TimeSpan.Zero));
        PerfBaseline back = PerfBaseline.FromJson(b.ToJson());
        Assert.Equal(b.Machine, back.Machine);
        Assert.Equal(b.Seed, back.Seed);
        Assert.Equal(b.CapturedAtUtc, back.CapturedAtUtc);
        Assert.Equal(b.Entries, back.Entries);
        Assert.StartsWith("2026-03-04T05:06:07", back.CapturedAtUtc);
        Assert.Contains("\"medianMs\"", b.ToJson());                              // the file is meant to be read by people
    }

    [Theory]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("{}")]
    [InlineData("[1,2,3]")]
    public void Baseline_RefusesWhatIsNotABaseline(string text) => Assert.Throws<FormatException>(() => PerfBaseline.FromJson(text));

    [Fact]
    public void Baseline_RefusesAnotherSchema_AndDuplicateIds()
    {
        PerfBaseline good = BaselineOf(Machine, ("a", 1, 1));
        string future = good.ToJson().Replace("\"schema\": 1", "\"schema\": 2");
        FormatException ex = Assert.Throws<FormatException>(() => PerfBaseline.FromJson(future));
        Assert.Contains("schema 2", ex.Message);
        PerfBaseline twice = BaselineOf(Machine, ("a", 1, 1), ("a", 2, 2));
        Assert.Throws<FormatException>(() => PerfBaseline.FromJson(twice.ToJson()));
    }

    // ───────────── comparer ─────────────

    private static PerfDelta One(PerfBaseline b, PerfResult r, MachineInfo? machine = null, PerfTolerance? tol = null) =>
        Assert.Single(PerfComparer.Compare(b, [r], machine ?? Machine, tol));

    [Theory]
    [InlineData(10.0, 11.0, TimeVerdict.Same)]
    [InlineData(10.0, 12.5, TimeVerdict.Same)]
    [InlineData(10.0, 12.6, TimeVerdict.Slower)]
    [InlineData(10.0, 8.1, TimeVerdict.Same)]
    [InlineData(10.0, 7.9, TimeVerdict.Faster)]
    [InlineData(0.001, 0.04, TimeVerdict.Same)]       // below the timer floor both count as 0.05 ms
    public void Comparer_TimeVerdicts_FollowTheTolerance(double before, double after, TimeVerdict expected)
    {
        PerfDelta d = One(BaselineOf(Machine, ("a", before, 0)), Result("a", after, 0));
        Assert.Equal(expected, d.Time);
        Assert.Equal(expected == TimeVerdict.Slower, d.IsRegression);
    }

    [Fact]
    public void Comparer_OnAnotherMachineTimeIsNotComparable_ButAllocationStillIs()
    {
        MachineInfo other = Machine with { Cores = 2 };
        PerfDelta slowButOtherMachine = One(BaselineOf(Machine, ("a", 1, 1000)), Result("a", 500, 1000), other);
        Assert.Equal(TimeVerdict.NotComparable, slowButOtherMachine.Time);
        Assert.False(slowButOtherMachine.IsRegression);

        PerfDelta moreBytes = One(BaselineOf(Machine, ("a", 1, 100_000)), Result("a", 1, 200_000), other);
        Assert.Equal(AllocVerdict.More, moreBytes.Alloc);
        Assert.True(moreBytes.IsRegression);
    }

    [Theory]
    [InlineData(1000, 4000, AllocVerdict.Same)]         // +3000 bytes: inside the absolute allowance
    [InlineData(100_000, 114_000, AllocVerdict.Same)]   // +14 %: inside 10 % + 4096
    [InlineData(100_000, 115_000, AllocVerdict.More)]
    [InlineData(100_000, 80_000, AllocVerdict.Less)]
    [InlineData(100_000, 95_000, AllocVerdict.Same)]
    [InlineData(0, 4096, AllocVerdict.Same)]
    [InlineData(0, 4097, AllocVerdict.More)]
    public void Comparer_AllocationVerdicts(long before, long after, AllocVerdict expected)
    {
        PerfDelta d = One(BaselineOf(Machine, ("a", 1, before)), Result("a", 1, after));
        Assert.Equal(expected, d.Alloc);
    }

    [Fact]
    public void Comparer_MissingScenarioIsReportedOnlyWhenAsked_AndANewOneIsNeverARegression()
    {
        PerfBaseline b = BaselineOf(Machine, ("a", 1, 1), ("gone", 1, 1));
        PerfResult[] now = [Result("a", 1, 1), Result("fresh", 1, 1)];

        IReadOnlyList<PerfDelta> partial = PerfComparer.Compare(b, now, Machine);
        Assert.DoesNotContain(partial, d => d.Id == "gone");
        Assert.Equal(Presence.NewNow, partial.Single(d => d.Id == "fresh").Presence);
        Assert.DoesNotContain(partial, d => d.IsRegression);

        IReadOnlyList<PerfDelta> strict = PerfComparer.Compare(b, now, Machine, reportMissing: true);
        Assert.True(strict.Single(d => d.Id == "gone").IsRegression);
    }

    // ───────────── report and environment ─────────────

    [Fact]
    public void Report_UsesADotAsTheDecimalSeparator_WhateverTheCulture()
    {
        CultureInfo old = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new CultureInfo("de-DE");
            string text = PerfReport.ToText([Result("a", 1.5, 2048)], Machine, ["be careful"]);
            Assert.Contains("1.500", text);
            Assert.Contains("2.0", text);
            Assert.Contains("WARNING: be careful", text);
            Assert.DoesNotContain("1,500", text);
            Assert.Contains("| a | 1.500 |", PerfReport.ToMarkdown([Result("a", 1.5, 2048)], Machine));
        }
        finally { CultureInfo.CurrentCulture = old; }
    }

    [Fact]
    public void Report_Comparison_NamesRegressionsAndMissingScenarios()
    {
        PerfBaseline b = BaselineOf(Machine, ("a", 1, 1), ("gone", 1, 1));
        IReadOnlyList<PerfDelta> deltas = PerfComparer.Compare(b, [Result("a", 9, 1)], Machine, reportMissing: true);
        string text = PerfReport.ToText(deltas);
        Assert.Contains("REGRESSION  a", text);
        Assert.Contains("MISSING", text);
    }

    [Fact]
    public void Environment_WarnsAboutDebugBuildsDebuggersAndOneCore_AndStaysQuietOtherwise()
    {
        Assert.Empty(PerfEnvironment.Warnings(Machine));
        Assert.Contains(PerfEnvironment.Warnings(Machine with { Optimized = false }), w => w.Contains("Debug build"));
        Assert.Contains(PerfEnvironment.Warnings(Machine with { DebuggerAttached = true }), w => w.Contains("debugger"));
        Assert.Contains(PerfEnvironment.Warnings(Machine with { Cores = 1 }), w => w.Contains("one logical core"));
        Assert.Contains(PerfEnvironment.Warnings(Machine, "cpu"), w => w.Contains("PAINTAPP_SURFACE=cpu"));
        Assert.Equal(MachineInfo.Capture().Cores, Environment.ProcessorCount);
        Assert.False(string.IsNullOrWhiteSpace(MachineInfo.Capture().Fingerprint));
    }

    // ───────────── stroke meter and the worker ─────────────

    private static long Ticks(double ms) => (long)(ms * Stopwatch.Frequency / 1000.0);

    [Fact]
    public void StrokeMeter_AddsStepsAndKeepsTheWorstOne()
    {
        long clock = 0, bytes = 0;
        var meter = new StrokeMeter(() => clock, () => bytes);

        StrokeMeter.Mark m1 = meter.Start();
        clock += Ticks(7);
        bytes += 1000;
        meter.Stop(m1, points: 4);

        StrokeMeter.Mark m2 = meter.Start();
        clock += Ticks(3);
        bytes += 500;
        meter.Stop(m2, points: 2);

        StrokeMeter.Mark m3 = meter.Start();
        clock += Ticks(2);
        bytes += 250;
        StrokeMetrics total = meter.Finish(m3);

        Assert.Equal(3, total.Steps);
        Assert.Equal(6, total.Points);
        Assert.Equal(12.0, total.BusyMs, 3);
        Assert.Equal(7.0, total.MaxStepMs, 3);
        Assert.Equal(1750, total.AllocatedBytes);

        StrokeMeter.Mark next = meter.Start();                                   // Finish started a fresh stroke
        clock += Ticks(1);
        Assert.Equal(1, meter.Finish(next).Steps);
    }

    [Fact]
    public void StrokeMeter_ResetForgetsAndAnAllocationCounterGoingBackwardsIsClampedToZero()
    {
        long clock = 0, bytes = 5000;
        var meter = new StrokeMeter(() => clock, () => bytes);
        StrokeMeter.Mark m = meter.Start();
        clock += Ticks(5);
        meter.Stop(m);
        meter.Reset();
        StrokeMeter.Mark m2 = meter.Start();
        bytes = 100;                                                              // never happens for a real thread; the meter must not report negative bytes
        StrokeMetrics total = meter.Finish(m2);
        Assert.Equal(1, total.Steps);
        Assert.Equal(0, total.AllocatedBytes);
    }

    [Fact]
    public void StrokeMetrics_StatusTextUsesInvariantNumbers()
    {
        CultureInfo old = CultureInfo.CurrentCulture;
        try
        {
            CultureInfo.CurrentCulture = new CultureInfo("fa-IR");
            string text = new StrokeMetrics(12, 300, 41.26, 9.04, 3_250_000).ToStatusText();
            Assert.Equal("brush: 12 steps, 41.3 ms busy (worst step 9 ms), 3.1 MB allocated", text);
        }
        finally { CultureInfo.CurrentCulture = old; }
    }

    private static StrokePoint[] Path() =>
        [.. Enumerable.Range(0, 24).Select(i => new StrokePoint(new Vector2(20 + i * 6f, 100f + 30f * MathF.Sin(i * 0.4f)), 0.5f + 0.5f * (i % 3) / 2f))];

    private static BrushSettings SmallBrush() => new() { Diameter = 12f, Hardness = 0.6f, Spacing = 0.2f, Color = new Vector4(0.1f, 0.5f, 0.9f, 1f) };

    private static void Stroke(StrokeWorker worker, Layer layer, bool end)
    {
        StrokePoint[] pts = Path();
        worker.Begin(layer, SmallBrush(), pts[0], null, seed: 4);
        for (int i = 1; i < pts.Length; i += 6) worker.Extend(pts[i..Math.Min(pts.Length, i + 6)]);
        if (end) worker.End(); else worker.Cancel();
        Assert.True(worker.FlushToUi(TimeSpan.FromSeconds(20)));
    }

    [Fact]
    public void Worker_ReportsWhatTheLastStrokeCost_AndACancelledStrokeDoesNotLeakIntoTheNext()
    {
        var layer = new Layer(Guid.NewGuid(), "w", new CpuLayerSurface(200, 200));
        using var worker = new StrokeWorker(new CpuStrokeRunner { Parallelism = 1 }, new TileGrid(200, 200), new ManualUiScheduler());
        Assert.Null(worker.LastStroke);

        Stroke(worker, layer, end: false);                                        // cancelled
        Assert.Null(worker.LastStroke);

        Stroke(worker, layer, end: true);
        StrokeMetrics afterCancel = worker.LastStroke!;
        Assert.NotNull(afterCancel);
        Assert.True(afterCancel.Steps >= 3, "Begin, at least one batch of points and End are three steps");
        Assert.True(afterCancel.BusyMs > 0);
        Assert.True(afterCancel.AllocatedBytes > 0);
        Assert.Equal(23, afterCancel.Points);

        using var fresh = new StrokeWorker(new CpuStrokeRunner { Parallelism = 1 }, new TileGrid(200, 200), new ManualUiScheduler());
        var layer2 = new Layer(Guid.NewGuid(), "w2", new CpuLayerSurface(200, 200));
        Stroke(fresh, layer2, end: true);
        Assert.Equal(23, fresh.LastStroke!.Points);                               // the cancelled stroke added nothing to the count
    }

    /// <summary>Runs every posted action AT ONCE on the posting thread. It deliberately BREAKS the IUiScheduler promise ("not before returning") so that the ordering is observable: a UI thread that drains the outbox early can see Finished while the worker is still inside its step.</summary>
    private sealed class InlineScheduler : IUiScheduler
    {
        public void Post(Action action) => action();
    }

    [Fact]
    public void Worker_TheCounterIsSetBeforeTheFinishedEventRuns_EvenWhenTheEventRunsAtOnce()
    {
        var layer = new Layer(Guid.NewGuid(), "w", new CpuLayerSurface(200, 200));
        using var worker = new StrokeWorker(new CpuStrokeRunner { Parallelism = 1 }, new TileGrid(200, 200), new InlineScheduler());
        StrokeMetrics? seenInEvent = null;
        worker.Finished += _ => seenInEvent = worker.LastStroke;
        Stroke(worker, layer, end: true);
        Assert.NotNull(seenInEvent);
        Assert.Same(worker.LastStroke, seenInEvent);
    }
}

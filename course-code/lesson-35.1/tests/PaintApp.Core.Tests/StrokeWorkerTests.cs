using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Display;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Threading;
using Xunit;

namespace PaintApp.Core.Tests;

/// <summary>Lesson 34: the brush runs on a worker thread. Same pixels as the direct runner, instant cancel, no lost points, no UI-thread work on the worker.</summary>
public class StrokeWorkerTests
{
    private const int Size = 300;
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(20);
    private static readonly PixelRect All = new(0, 0, Size, Size);

    private static (Layer Layer, CpuLayerSurface Surface) MakeLayer()
    {
        var surface = new CpuLayerSurface(Size, Size);
        return (new Layer(Guid.NewGuid(), "L", surface), surface);
    }

    private static StrokePoint P(float x, float y, float pressure = 0.8f) => new(new Vector2(x, y), pressure);

    private static StrokePoint[] Path(int count) =>
        [.. Enumerable.Range(0, count).Select(i => P(20 + i * 6f, 40 + 90f * MathF.Sin(i * 0.25f) + 100f, 0.3f + 0.7f * (i % 7) / 6f))];

    private static BrushSettings BrushFor(string kind)
    {
        var brush = new BrushSettings { Diameter = 20f, Hardness = 0.5f, Spacing = 0.2f, Color = new Vector4(0.1f, 0.4f, 0.9f, 1f) };
        if (kind == "scatter")
        {
            var s = brush.Get<Scattering>();
            s.Enabled = true;
            s.Scatter = 2.5f;
            s.Count = 3;
        }
        else if (kind == "wet")
        {
            brush.Opacity = 0.7f;
            brush.Get<WetEdges>().Enabled = true;
        }

        return brush;
    }

    private static byte[] Direct(string kind, StrokePoint[] points, MirrorPreset mirror = MirrorPreset.Off)
    {
        (Layer layer, CpuLayerSurface surface) = MakeLayer();
        var runner = new CpuStrokeRunner();
        MirrorSetup.Apply(runner.Assist, mirror, Size, Size);
        runner.Begin(layer, BrushFor(kind), points[0], null, seed: 5);
        runner.Extend(points[1..]);
        runner.End();
        return surface.ReadPixels(All);
    }

    private sealed class FakeSurface : ILayerSurface
    {
        public int Width => 10;
        public int Height => 10;
        public byte[] ReadPixels(PixelRect rect) => new byte[rect.Width * rect.Height * 4];
        public void WritePixels(PixelRect rect, byte[] rgba) { }
    }

    // ───────────── same pixels as the direct runner ─────────────

    [Theory]
    [InlineData("plain", MirrorPreset.Off)]
    [InlineData("scatter", MirrorPreset.Quad)]
    [InlineData("wet", MirrorPreset.Mandala8)]
    public void WorkerResult_EqualsTheDirectRunner_WhateverTheBatching(string kind, MirrorPreset mirror)
    {
        StrokePoint[] points = Path(40);
        byte[] expected = Direct(kind, points, mirror);

        (Layer layer, CpuLayerSurface surface) = MakeLayer();
        var runner = new CpuStrokeRunner();
        MirrorSetup.Apply(runner.Assist, mirror, Size, Size);
        var ui = new ManualUiScheduler();
        using var worker = new StrokeWorker(runner, new TileGrid(Size, Size), ui);
        StrokeOutcome? outcome = null;
        worker.Finished += o => outcome = o;

        worker.Begin(layer, BrushFor(kind), points[0], null, seed: 5);
        int at = 1;
        foreach (int batch in new[] { 3, 1, 20, 6, 9 })                 // uneven batches, like frames of different length
        {
            worker.Extend(points[at..(at + batch)]);
            at += batch;
        }

        worker.End();

        Assert.True(worker.FlushToUi(Wait));
        Assert.NotNull(outcome);
        Assert.Equal(StrokeCommitStatus.Committed, outcome!.Value.Status);
        Assert.Equal(expected, surface.ReadPixels(All));
    }

    // ───────────── the premise of merging ─────────────

    [Theory]
    [InlineData("plain", 1)]
    [InlineData("plain", 4)]
    [InlineData("scatter", 4)]
    [InlineData("wet", 7)]
    public void TheRunner_GivesTheSameEndResult_WhateverTheBatchSize(string kind, int batchSize)
    {
        StrokePoint[] points = Path(40);
        byte[] expected = Direct(kind, points);

        (Layer layer, CpuLayerSurface surface) = MakeLayer();
        var runner = new CpuStrokeRunner();
        runner.Begin(layer, BrushFor(kind), points[0], null, seed: 5);
        for (int i = 1; i < points.Length; i += batchSize) runner.Extend(points[i..Math.Min(points.Length, i + batchSize)]);
        runner.End();

        Assert.Equal(expected, surface.ReadPixels(All));
    }

    // ───────────── merging, never dropping ─────────────

    [Fact]
    public void QueuedPointBatches_AreMergedIntoOneExtend_AndNoPointIsLost()
    {
        (Layer layer, _) = MakeLayer();
        var runner = new CpuStrokeRunner();
        using var worker = new StrokeWorker(runner, new TileGrid(Size, Size), new ManualUiScheduler());
        StrokePoint[] points = Path(30);

        Assert.True(worker.TryBeginRead());              // we hold the gate: the worker blocks inside Begin, everything else queues up behind it
        try
        {
            worker.Begin(layer, BrushFor("plain"), points[0], null, seed: 5);
            for (int i = 0; i < 5; i++) worker.Extend(points[(1 + i * 5)..(6 + i * 5)]);
        }
        finally
        {
            worker.EndRead();
        }

        worker.End();
        Assert.True(worker.FlushToUi(Wait));

        StrokeWorkerStats stats = worker.Stats;
        Assert.Equal(25, stats.PointsProcessed);
        Assert.True(stats.ExtendCalls < 5, $"{stats.ExtendCalls} Extend calls for 5 messages: nothing was merged");
        Assert.Equal(0, stats.Dropped);
    }

    // ───────────── cancel ─────────────

    [Fact]
    public void Cancel_SkipsQueuedWorkWithoutRunningIt_AndRestoresTheLayer()
    {
        (Layer layer, CpuLayerSurface surface) = MakeLayer();
        byte[] blank = surface.ReadPixels(All);
        var runner = new CpuStrokeRunner();
        using var worker = new StrokeWorker(runner, new TileGrid(Size, Size), new ManualUiScheduler());
        int finished = 0, cancelled = 0;
        worker.Finished += _ => finished++;
        worker.Cancelled += () => cancelled++;
        StrokePoint[] points = Path(30);

        Assert.True(worker.TryBeginRead());              // hold the gate so that nothing after Begin can run yet
        worker.Begin(layer, BrushFor("plain"), points[0], null, seed: 5);
        Thread.Sleep(50);                                // let the worker pick Begin up and block on the gate
        for (int i = 0; i < 5; i++) worker.Extend(points[(1 + i * 5)..(6 + i * 5)]);
        worker.End();
        worker.Cancel();                                 // the user pressed Esc and released the mouse
        worker.EndRead();

        Assert.True(worker.FlushToUi(Wait));
        Assert.Equal(0, finished);
        Assert.Equal(1, cancelled);
        Assert.Equal(0, worker.Stats.ExtendCalls);        // the queued points were never drawn
        Assert.Equal(6, worker.Stats.Dropped);            // 5 Points + End
        Assert.False(runner.IsActive);
        Assert.Equal(blank, surface.ReadPixels(All));
    }

    [Fact]
    public void AfterACancel_TheNextStrokeWorksNormally()
    {
        StrokePoint[] points = Path(20);
        byte[] expected = Direct("plain", points);
        (Layer layer, CpuLayerSurface surface) = MakeLayer();
        using var worker = new StrokeWorker(new CpuStrokeRunner(), new TileGrid(Size, Size), new ManualUiScheduler());

        worker.Begin(layer, BrushFor("plain"), P(5, 5), null, seed: 1);
        worker.Extend([P(50, 60), P(90, 40)]);
        worker.Cancel();
        worker.Begin(layer, BrushFor("plain"), points[0], null, seed: 5);
        worker.Extend(points[1..]);
        worker.End();

        Assert.True(worker.FlushToUi(Wait));
        Assert.Equal(expected, surface.ReadPixels(All));
    }

    // ───────────── hand-over to the UI thread ─────────────

    [Fact]
    public void Results_ArriveOnlyWhenTheUiSchedulerRunsThem_AndTheWorkerIsBusyUntilThen()
    {
        (Layer layer, _) = MakeLayer();
        var ui = new ManualUiScheduler();
        using var worker = new StrokeWorker(new CpuStrokeRunner(), new TileGrid(Size, Size), ui);
        int finished = 0;
        worker.Finished += _ => finished++;

        worker.Begin(layer, BrushFor("plain"), P(30, 30), null, seed: 1);
        worker.Extend([P(60, 60)]);
        worker.End();
        Assert.True(worker.WaitIdle(Wait));              // the worker is done …

        Assert.Equal(0, finished);                       // … but nothing ran on "the UI thread"
        Assert.True(worker.IsBusy);                      // so Undo / Save must still wait
        Assert.True(ui.Pending > 0);

        ui.RunPending();
        Assert.Equal(1, finished);
        Assert.False(worker.IsBusy);
    }

    [Fact]
    public void DirtyTiles_AreDelivered_CoverEveryChangedPixel_AndTheSetIsReused()
    {
        (Layer layer, CpuLayerSurface surface) = MakeLayer();
        var grid = new TileGrid(Size, Size);
        var seen = new DirtyTileSet(grid);
        var runner = new CpuStrokeRunner();
        MirrorSetup.Apply(runner.Assist, MirrorPreset.Quad, Size, Size);
        var ui = new ManualUiScheduler();
        using var worker = new StrokeWorker(runner, grid, ui);
        int deliveries = 0;
        worker.Dirty += set => { deliveries++; seen.MarkAll(set); };

        worker.Begin(layer, BrushFor("wet"), P(30, 40), null, seed: 3);
        worker.Extend(Path(25)[1..]);
        worker.End();
        Assert.True(worker.FlushToUi(Wait));

        Assert.True(deliveries >= 1);
        Assert.True(deliveries <= worker.Stats.Messages);       // at most one delivery per piece of work, never one per dab
        byte[] after = surface.ReadPixels(All);
        int changed = 0;
        for (int i = 0; i < after.Length; i += 4)
        {
            if (after[i + 3] == 0) continue;
            changed++;
            int p = i / 4;
            Assert.True(seen.IsDirty(p % Size / 64, p / Size / 64), $"pixel {p % Size},{p / Size} is painted but its tile was never delivered");
        }

        Assert.True(changed > 200);
    }

    // ───────────── failure, lifetime, concurrency ─────────────

    [Fact]
    public void ARunnerException_BecomesAFaultedEvent_AndTheWorkerSurvives()
    {
        (Layer good, CpuLayerSurface surface) = MakeLayer();
        var bad = new Layer(Guid.NewGuid(), "bad", new FakeSurface());      // the CPU runner refuses it with NotSupportedException
        using var worker = new StrokeWorker(new CpuStrokeRunner(), new TileGrid(Size, Size), new ManualUiScheduler());
        Exception? fault = null;
        worker.Faulted += e => fault = e;

        worker.Begin(bad, BrushFor("plain"), P(5, 5), null, seed: 1);
        Assert.True(worker.FlushToUi(Wait));
        Assert.IsType<NotSupportedException>(fault);

        worker.Begin(good, BrushFor("plain"), P(50, 50), null, seed: 1);
        worker.End();
        Assert.True(worker.FlushToUi(Wait));
        Assert.True(surface.Pixel(50, 50).W > 0.5f);
    }

    [Fact]
    public void ARefusedBegin_StillAnswersThroughFinished()
    {
        (Layer layer, _) = MakeLayer();
        layer.Locked = true;
        using var worker = new StrokeWorker(new CpuStrokeRunner(), new TileGrid(Size, Size), new ManualUiScheduler());
        StrokeOutcome? outcome = null;
        worker.Finished += o => outcome = o;

        worker.Begin(layer, BrushFor("plain"), P(5, 5), null);
        worker.End();
        Assert.True(worker.FlushToUi(Wait));

        Assert.Equal(StrokeCommitStatus.LayerLocked, outcome!.Value.Status);
        Assert.Equal(StrokeCommitStatus.LayerLocked, CpuStrokeRunner.Check(layer));
        Assert.Equal(StrokeCommitStatus.NoLayer, CpuStrokeRunner.Check(null));
    }

    [Fact]
    public void Dispose_IsIdempotent_AndSendingAfterwardsThrows()
    {
        (Layer layer, _) = MakeLayer();
        var worker = new StrokeWorker(new CpuStrokeRunner(), new TileGrid(Size, Size), new ManualUiScheduler());
        worker.Dispose();
        worker.Dispose();

        Assert.Throws<ObjectDisposedException>(() => worker.Begin(layer, BrushFor("plain"), P(1, 1), null));
    }

    [Fact]
    public async Task ADisplayThreadThatKeepsReading_NeverBlocksTheWorker_AndNeverSeesAHalfStep()
    {
        (Layer layer, CpuLayerSurface surface) = MakeLayer();
        StrokePoint[] points = Path(40);
        byte[] expected = Direct("plain", points);
        using var worker = new StrokeWorker(new CpuStrokeRunner(), new TileGrid(Size, Size), new ManualUiScheduler());
        using var stop = new CancellationTokenSource();
        int reads = 0, skipped = 0;
        using var readerStarted = new ManualResetEventSlim();

        Task reader = Task.Run(() =>
        {
            while (!stop.IsCancellationRequested)
            {
                if (worker.TryBeginRead())
                {
                    try { _ = surface.ReadPixels(All); reads++; }      // the display flush: reads the layer between two steps
                    finally { worker.EndRead(); }
                }
                else skipped++;

                readerStarted.Set();
                Thread.Sleep(1);
            }
        });

        Assert.True(readerStarted.Wait(Wait), "the reader thread never ran");   // lesson 35: without this the assertion below depended on thread start-up timing
        worker.Begin(layer, BrushFor("plain"), points[0], null, seed: 5);
        for (int i = 1; i < points.Length; i += 4) worker.Extend(points[i..Math.Min(points.Length, i + 4)]);
        worker.End();

        Assert.True(worker.FlushToUi(Wait), "the worker did not finish: the reader starved it");
        stop.Cancel();
        await reader.WaitAsync(Wait);

        Assert.True(worker.TryBeginRead());                 // an idle worker never holds the gate
        worker.EndRead();
        Assert.True(reads + skipped > 0);                   // (how many reads got in is timing, so it is not asserted)
        Assert.Equal(expected, surface.ReadPixels(All));
    }

    [Fact]
    public void ManualScheduler_RunsInOrder_AndIncludesWhatTheActionsQueue()
    {
        var ui = new ManualUiScheduler();
        var log = new List<int>();
        ui.Post(() => { log.Add(1); ui.Post(() => log.Add(3)); });
        ui.Post(() => log.Add(2));

        Assert.Equal(3, ui.RunPending());
        Assert.Equal([1, 2, 3], log);
        Assert.Equal(0, ui.RunPending());
    }
}

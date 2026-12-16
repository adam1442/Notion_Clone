using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Media.Imaging;
using PaintApp.Core.App;
using PaintApp.Core.Display;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;
using PaintApp.Core.Threading;

namespace PaintApp.Wpf;

/// <summary>
/// Lessons 33 + 34: the screen is updated by TILES, once per rendered frame, and the brush runs on a worker thread.
///   anything that changes pixels on the UI thread → RefreshRect(rect)  (marks tiles; cheap)
///   the brush (worker thread)                      → StrokeWorker.Dirty (tiles, delivered on the UI thread) → the same marking
///   CompositionTarget.Rendering                    → FlushDisplay(): TryBeginRead (never waits), recompute the dirty tiles,
///                                                    copy each joined run into the WriteableBitmap, AddDirtyRect, ONE Lock/Unlock
/// </summary>
public partial class MainWindow
{
    private DisplayCompositor _display = null!;
    private DirtyTileSet _strokeTiles = null!;       // every tile the running stroke touched: needed again at the end (the exact result differs from the preview)
    private StrokeWorker _worker = null!;
    private bool _strokeOpen;                        // UI-thread truth: the mouse is down and a stroke was handed to the worker

    private void CreateDisplay(PaintDocument doc)
    {
        if (_worker is not null)
        {
            _worker.FlushToUi();                     // LoadSession already did this before the session changed; harmless twice
            _worker.Dispose();
        }

        _display = new DisplayCompositor(doc);
        _strokeTiles = new DirtyTileSet(_display.Grid);
        _worker = new StrokeWorker(_runner, _display.Grid, new DispatcherScheduler(Dispatcher));
        _worker.Dirty += OnWorkerDirty;
        _worker.Finished += OnStrokeFinished;
        _worker.Cancelled += OnStrokeCancelled;
        _worker.Faulted += OnStrokeFaulted;
        _strokeOpen = false;
    }

    /// <summary>Block (briefly) until the brush thread is idle and its results are applied. Before anything that reads or replaces the whole document.</summary>
    private void SettleWorker()
    {
        if (_worker is not null && !_strokeOpen) _worker.FlushToUi();
    }

    private bool StrokeBusy => _strokeOpen || (_worker?.IsBusy ?? false);

    private void OnWorkerDirty(DirtyTileSet tiles)
    {
        _display.Invalidate(tiles);
        _strokeTiles.MarkAll(tiles);
    }

    private void OnStrokeFinished(StrokeOutcome outcome)
    {
        InvalidateStrokeTiles();                     // the exact result differs from the preview in the touched tiles only
        if (outcome.Command is not null && _worker.LastStroke is { } cost) PerfText.Text = cost.ToStatusText();   // lesson 42
        if (outcome.Command is not null) PushCommand(outcome.Command, PixelRect.Empty);
        else if (outcome.Status != StrokeCommitStatus.Committed) Status(StatusFor(outcome.Status));
        UpdateChrome();
    }

    private void OnStrokeCancelled()
    {
        InvalidateStrokeTiles();
        UpdateChrome();
    }

    private void OnStrokeFaulted(Exception error)
    {
        _strokeOpen = false;
        _drag = Drag.None;
        _hold.Stop();
        InvalidateStrokeTiles();
        Status($"The stroke failed and was undone: {error.Message}");
        UpdateChrome();
    }

    private void InvalidateStrokeTiles()
    {
        _display.Invalidate(_strokeTiles);
        _strokeTiles.Clear();
    }

    private void FlushDisplay()
    {
        if (!_display.HasDirty) return;
        if (!_worker.TryBeginRead()) return;         // the brush is mid-step: skip this frame, the tiles stay dirty

        try
        {
            _bitmap.Lock();
            try
            {
                _display.Flush(UploadRun);
            }
            finally
            {
                _bitmap.Unlock();
            }
        }
        finally
        {
            _worker.EndRead();
        }

        FlushStats stats = _display.LastFlush;
        TileText.Text = $"tiles {stats.Tiles} · runs {stats.Runs} · {stats.Pixels / 1000.0:0.#} kpx   ";
    }

    private void UploadRun(PixelRect run)
    {
        int width = _display.Grid.Width;
        int stride = _bitmap.BackBufferStride;
        for (int row = 0; row < run.Height; row++)
        {
            int y = run.Y + row;
            Marshal.Copy(_display.Bgra, (y * width + run.X) * 4, _bitmap.BackBuffer + y * stride + run.X * 4, run.Width * 4);
        }

        _bitmap.AddDirtyRect(new Int32Rect(run.X, run.Y, run.Width, run.Height));
    }
}

using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Brushes.Smudge;
using PaintApp.Core.Compositing;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Preview;
using PaintApp.Core.Selection;

namespace PaintApp.Core.App;

public readonly record struct StrokeOutcome(StrokeCommitStatus Status, IHistoryCommand? Command, PixelRect Dirty);

/// <summary>
/// One brush / eraser / smudge stroke on the CPU, from mouse-down to mouse-up, directly on an <see cref="ICpuPixels"/> surface (dense <see cref="CpuLayerSurface"/> or <see cref="TiledSurface"/>).
/// This is the host-side glue that lessons 17 to 21 left unwired (HANDOFF: "not connected to the app").
///
///   Begin ─ StrokeSession (stabilizer → interpolator → pipeline → symmetry) produces dabs
///   Extend ─ dabs are drawn into a CpuStrokeRaster; the touched rectangle is BLENDED INTO THE LAYER for display (live preview)
///   End ─ the original pixels are put back and the exact result (LayerPainter.Commit: wet edges, build-up, …) is blended once;
///         the selection restricts the change; one PixelPatchCommand is returned = one undo step.
///
/// Live preview ignores alpha filters (wet edges) because they need the whole stroke; they appear on mouse-up. Smudge works in place and
/// the engine itself produces the command. Selection is not applied to Smudge (debt, see the lesson).
/// </summary>
public sealed class CpuStrokeRunner
{
    private readonly StrokeSession _session = new();
    private readonly List<Dab> _dabs = new(32);

    private Layer? _layer;
    private ICpuPixels? _surface;
    private BrushSettings _brush = new();
    private CpuStrokeRaster? _raster;
    private SmudgeEngine? _smudge;
    private TileSnapshot? _original;
    private CpuStrokeRaster? _pool;      // the raster of the previous stroke, cleared, kept for reuse
    private SelectionMask? _selection;
    private PixelRect _dirty;

    public StrokeAssist Assist => _session.Assist;

    /// <summary>Threads a dab batch may use. Default: all cores but one, so the UI thread keeps a core to repaint and to read the pen.</summary>
    public int Parallelism { get; set; } = Math.Max(1, Environment.ProcessorCount - 1);

    public bool IsActive => _session.IsActive;

    /// <summary>
    /// Lesson 33: raised for EVERY dab with the canvas rectangle that dab touched (already clipped to the canvas). The window turns each
    /// rectangle into dirty tiles. Why not only the union returned by Extend? With a mirror the dabs are far apart and their union is the whole canvas.
    /// </summary>
    public event Action<PixelRect>? DabTouched;

    /// <summary>Union of everything touched so far (canvas coordinates).</summary>
    public PixelRect Dirty => _dirty;

    public ulong Seed => _session.Seed;

    /// <summary>
    /// Lesson 34: "may a stroke start on this layer?" as a pure function, so the UI thread can answer (and show the reason) BEFORE it hands the stroke
    /// to the worker thread. <see cref="Begin"/> uses the same function: one rule, two callers.
    /// </summary>
    public static StrokeCommitStatus Check(Layer? layer)
    {
        if (layer is null) return StrokeCommitStatus.NoLayer;
        if (layer.Locked) return StrokeCommitStatus.LayerLocked;
        if (!layer.Visible) return StrokeCommitStatus.LayerHidden;
        return StrokeCommitStatus.Committed;
    }

    /// <summary>Starts a stroke. The status says why it could not start (no layer, locked, hidden) — the UI shows it in the status bar.</summary>
    public StrokeCommitStatus Begin(Layer? layer, BrushSettings brush, StrokePoint first, SelectionMask? selection, ulong? seed = null)
    {
        if (IsActive) throw new InvalidOperationException("A stroke is already running.");
        StrokeCommitStatus check = Check(layer);
        if (check != StrokeCommitStatus.Committed) return check;
        if (layer is null) return StrokeCommitStatus.NoLayer;     // Check already said so; this line only tells the compiler
        if (layer.Surface is not ICpuPixels surface) throw new NotSupportedException("The CPU runner needs a surface with in-memory pixels (ICpuPixels).");

        _layer = layer;
        _surface = surface;
        _brush = brush.Clone();
        _selection = selection;
        _dirty = PixelRect.Empty;
        _raster = null;
        _smudge = null;
        _original = null;

        if (_brush.Mode == BrushMode.Paint && SmudgeBrush.IsActive(_brush))
        {
            _smudge = new SmudgeEngine(surface, _brush);
        }
        else
        {
            _raster = _pool is not null && _pool.Width == surface.Width && _pool.Height == surface.Height ? _pool : new CpuStrokeRaster(surface.Width, surface.Height);
            _pool = null;
            _original = new TileSnapshot(surface);
        }

        if (_raster is not null) _raster.MaxDegreeOfParallelism = Parallelism;
        _dabs.Clear();
        _session.Begin(first, _brush, _dabs, seed);
        Consume();
        return StrokeCommitStatus.Committed;
    }

    private PixelRect Canvas => new(0, 0, _surface!.Width, _surface.Height);

    /// <summary>Feeds more input points. Returns the rectangle whose pixels changed (to refresh the screen).</summary>
    public PixelRect Extend(IEnumerable<StrokePoint> points)
    {
        if (!IsActive) return PixelRect.Empty;
        _dabs.Clear();
        foreach (StrokePoint p in points) _session.Extend(p, _brush, _dabs);
        return Consume();
    }

    /// <summary>Time passes without movement (build-up / airbrush).</summary>
    public PixelRect Tick(float seconds)
    {
        if (!IsActive) return PixelRect.Empty;
        _dabs.Clear();
        _session.Tick(seconds, _brush, _dabs);
        return Consume();
    }

    private PixelRect Consume()
    {
        if (_dabs.Count == 0) return PixelRect.Empty;

        PixelRect touched = PixelRect.Empty;
        if (_smudge is not null)
        {
            foreach (Dab dab in _dabs)
            {
                PixelRect part = _smudge.Apply(dab);
                touched = touched.Union(part);
                if (!part.IsEmpty) DabTouched?.Invoke(part);
            }
        }
        else
        {
            _raster!.Draw(_brush, _dabs);
            foreach (Dab dab in _dabs)
            {
                PixelRect part = dab.Bounds.Intersect(Canvas);
                touched = touched.Union(part);
                if (!part.IsEmpty) DabTouched?.Invoke(part);
            }
            Preview(touched);
        }

        _dirty = _dirty.Union(touched);
        return touched;
    }

    // Lesson 32d: scratch buffers reused by every preview step (grow-only, trimmed after the stroke). Before: three fresh arrays per step.
    private const int ScratchKeepPixels = 4_000_000;       // ≈ 4 M px = 64 MB of Vector4: bigger than that is not kept after the stroke
    private Vector4[] _strokeScratch = [];
    private byte[] _beforeScratch = [];
    private byte[] _afterScratch = [];

    private static void Grow<T>(ref T[] buffer, int length)
    {
        if (buffer.Length < length) buffer = new T[Math.Max(length, buffer.Length + buffer.Length / 2)];
    }

    /// <summary>Blend the stroke so far into the layer inside <paramref name="rect"/>, starting from the ORIGINAL pixels (never from an already-blended state).</summary>
    private void Preview(PixelRect rect)
    {
        PixelRect r = SelectionClip.ClippedRect(_selection, rect).Intersect(Canvas);
        if (r.IsEmpty) return;

        int pixels = r.Width * r.Height;
        Grow(ref _strokeScratch, pixels);
        Grow(ref _beforeScratch, pixels * 4);
        Grow(ref _afterScratch, pixels * 4);

        _original!.Capture(r);                  // first touch of a tile: keep its pixels BEFORE the preview overwrites them
        _original.CropInto(_beforeScratch, r);
        _raster!.PreviewPremultipliedInto(_strokeScratch, _brush.Opacity, r);
        BlendInto(_beforeScratch, _strokeScratch, _afterScratch, pixels);

        if (_selection is null)
        {
            _surface!.WritePixels(r, _afterScratch.AsSpan(0, pixels * 4));
            return;
        }

        // A selection needs exact-size arrays (SelectionClip.Restrict checks the length): copy. Debt: give Restrict a span overload.
        byte[] before = _beforeScratch.AsSpan(0, pixels * 4).ToArray();
        byte[] after = _afterScratch.AsSpan(0, pixels * 4).ToArray();
        _surface!.WritePixels(r, SelectionClip.Restrict(_selection, r, before, after));
    }

    /// <summary>Only the first <paramref name="pixels"/> entries of the three buffers are read or written; whatever an older, larger step left behind is ignored.</summary>
    private void BlendInto(byte[] before, Vector4[] stroke, byte[] after, int pixels)
    {
        BlendMode blend = StrokeBlend.ModeOf(_brush);
        Buffer.BlockCopy(before, 0, after, 0, pixels * 4);
        for (int i = 0; i < pixels; i++)
        {
            Vector4 s = stroke[i];
            if (s.W <= 0f) continue;
            int o = i * 4;
            var d = new Vector4(before[o], before[o + 1], before[o + 2], before[o + 3]) / 255f;
            Vector4 result = PixelCompositor.Apply(_brush.Mode, blend, s, d);
            after[o] = CpuLayerSurface.ToByte(result.X);
            after[o + 1] = CpuLayerSurface.ToByte(result.Y);
            after[o + 2] = CpuLayerSurface.ToByte(result.Z);
            after[o + 3] = CpuLayerSurface.ToByte(result.W);
        }
    }

    private void TrimScratch()
    {
        if (_strokeScratch.Length > ScratchKeepPixels) { _strokeScratch = []; _beforeScratch = []; _afterScratch = []; }
    }

    public StrokeOutcome End()
    {
        if (!IsActive) return new StrokeOutcome(StrokeCommitStatus.NothingChanged, null, PixelRect.Empty);

        _dabs.Clear();
        _session.End(_brush, _dabs);
        Consume();

        string name = _smudge is not null ? "Smudge" : _brush.Mode == BrushMode.Erase ? "Erase" : "Brush stroke";
        PixelRect dirty = _dirty;
        StrokeOutcome outcome;

        if (_smudge is not null)
        {
            IHistoryCommand? command = _smudge.Finish(name);
            outcome = new StrokeOutcome(command is null ? StrokeCommitStatus.NothingChanged : StrokeCommitStatus.Committed, command, dirty);
        }
        else
        {
            PixelRect r = SelectionClip.ClippedRect(_selection, dirty).Intersect(Canvas);
            outcome = r.IsEmpty ? new StrokeOutcome(StrokeCommitStatus.NothingChanged, null, dirty) : CommitExact(r, name, dirty);
        }

        Reset();
        return outcome;
    }

    private StrokeOutcome CommitExact(PixelRect r, string name, PixelRect dirty)
    {
        byte[] before = _original!.Crop(r);
        _surface!.WritePixels(r, before);                                   // back to the original
        StrokeCommit exact = LayerPainter.Commit(_layer, _raster!, _brush, r, name); // exact blend (wet edges …) written into the layer
        if (exact.Status != StrokeCommitStatus.Committed)
            return new StrokeOutcome(exact.Status, null, dirty);

        byte[] after = SelectionClip.Restrict(_selection, r, before, _surface.ReadPixels(r));
        _surface.WritePixels(r, after);
        if (before.AsSpan().SequenceEqual(after)) return new StrokeOutcome(StrokeCommitStatus.NothingChanged, null, dirty);
        return new StrokeOutcome(StrokeCommitStatus.Committed, new PixelPatchCommand(name, _surface, r, before, after), dirty);
    }

    /// <summary>Abandons the stroke and restores the layer (Escape, lost capture).</summary>
    public PixelRect Cancel()
    {
        if (!IsActive) return PixelRect.Empty;
        PixelRect dirty = _dirty;
        if (_smudge is not null) _smudge.Finish("Smudge")?.Undo();
        else if (!dirty.IsEmpty) _surface!.WritePixels(dirty, _original!.Crop(dirty));
        _dabs.Clear();
        _session.End(_brush, _dabs);
        Reset();
        return dirty;
    }

    private void Reset()
    {
        if (_raster is not null)
        {
            _raster.Clear(_raster.AlignToTiles(_dirty));   // lesson 31: nothing outside the dirty rectangle was painted, so touched tiles go back to the pool
            _pool = _raster;
        }

        _raster = null;
        _smudge = null;
        _original = null;
        _layer = null;
        _surface = null;
        _selection = null;
        _dirty = PixelRect.Empty;
        TrimScratch();
    }
}

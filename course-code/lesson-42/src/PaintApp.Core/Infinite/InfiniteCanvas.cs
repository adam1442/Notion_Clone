using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Infinite;

/// <summary>
/// Lesson 36: everything the infinite window needs in one object — the plane, the camera, an optional frame, undo, a stroke, export and render.
/// The window (WPF) only forwards mouse events and shows the bytes from <see cref="Render"/>. One layer; layers, masks and the selection on
/// the infinite plane are debts (the document model of lessons 17–22 still has a fixed <c>CanvasSize</c>).
/// </summary>
public sealed class InfiniteCanvas
{
    /// <summary>Extra pixels around the visible area that a stroke may reach (a wide brush at the screen edge still paints its whole dab).</summary>
    public const int WindowMargin = 64;

    /// <summary>A stroke window is at most this many pixels on a side. The stroke buffer is tile-sparse, but the engine still addresses a Width × Height.</summary>
    public const int MaxWindowSide = 4096;

    private readonly InfiniteStrokeRunner _runner = new();

    public InfiniteCanvas() => _runner.WorldDabTouched += rect => WorldChanged?.Invoke(rect);

    public InfiniteSurface Surface { get; } = new();

    public UndoStack History { get; } = new();

    public Camera Camera { get; } = new();

    /// <summary>The "document bounds": a rectangle the user chose (a page). Not a limit — paint outside it is kept.</summary>
    public PixelRect? Frame { get; set; }

    public bool IsStroking => _runner.IsActive;

    /// <summary>The world rectangle the running stroke can paint in (empty when idle).</summary>
    public PixelRect StrokeWindow => _runner.Window;

    /// <summary>Raised for every dab with the world rectangle it touched.</summary>
    public event Action<PixelRect>? WorldChanged;

    /// <summary>Raised after Undo, Redo and Clear: the changed area is not tracked, so the view must be redrawn.</summary>
    public event Action? Invalidated;

    public PixelRect ContentBounds() => Surface.ContentBounds();

    /// <summary>
    /// The stroke window for a stroke that starts at <paramref name="first"/>: the visible area plus a margin, limited to a
    /// <paramref name="maxSide"/> square centred on the first point when the view is larger (zoomed far out). Always inside the limits.
    /// </summary>
    public static PixelRect ChooseWindow(PixelRect visible, Vector2 first, int margin = WindowMargin, int maxSide = MaxWindowSide)
    {
        PixelRect wanted = visible.Inflate(margin);
        int w = Math.Min(wanted.Width, maxSide);
        int h = Math.Min(wanted.Height, maxSide);
        if (wanted.IsEmpty) return PixelRect.Empty;

        int x = wanted.Width <= maxSide ? wanted.X : (int)MathF.Floor(first.X) - w / 2;
        int y = wanted.Height <= maxSide ? wanted.Y : (int)MathF.Floor(first.Y) - h / 2;
        return new PixelRect(x, y, w, h).Intersect(InfiniteSurface.Limits);
    }

    public StrokeCommitStatus BeginStroke(BrushSettings brush, StrokePoint firstWorld, Vector2 viewport, ulong? seed = null)
    {
        PixelRect window = ChooseWindow(Camera.VisibleWorldRect(viewport), firstWorld.Position);
        if (window.IsEmpty) return StrokeCommitStatus.NothingChanged;
        return _runner.Begin(Surface, window, brush, firstWorld, seed);
    }

    public PixelRect ExtendStroke(IEnumerable<StrokePoint> worldPoints) => _runner.Extend(worldPoints);

    public PixelRect TickStroke(float seconds) => _runner.Tick(seconds);

    /// <summary>Finishes the stroke; a committed stroke becomes ONE undo step.</summary>
    public InfiniteOutcome EndStroke()
    {
        InfiniteOutcome outcome = _runner.End();
        if (outcome.Command is not null) History.Push(outcome.Command);
        return outcome;
    }

    public PixelRect CancelStroke() => _runner.Cancel();

    public bool Undo()
    {
        bool done = !IsStroking && History.Undo();
        if (done) Invalidated?.Invoke();
        return done;
    }

    public bool Redo()
    {
        bool done = !IsStroking && History.Redo();
        if (done) Invalidated?.Invoke();
        return done;
    }

    /// <summary>
    /// Lesson 36b: replaces everything with a loaded sheet (pixels, frame, view). The history is cleared: its patches describe the old pixels.
    /// Cannot be called during a stroke.
    /// </summary>
    public void Load(SheetData data)
    {
        if (IsStroking) throw new InvalidOperationException("Finish or cancel the stroke first.");
        Surface.Clear();
        foreach (PixelRect rect in data.Surface.AllocatedTileRects()) Surface.WritePixels(rect, data.Surface.ReadPixels(rect));
        History.Clear();
        Frame = data.Frame;
        Camera.Zoom = data.Zoom;
        Camera.Offset = data.Offset;
        Invalidated?.Invoke();
    }

    /// <summary>Removes all pixels. Not undoable (the history is cleared too, because its patches would point at pixels that no longer exist).</summary>
    public void Clear()
    {
        if (IsStroking) return;
        Surface.Clear();
        History.Clear();
        Invalidated?.Invoke();
    }

    public PixelRect AreaOf(ExportArea area) => InfiniteExport.AreaOf(Surface, Frame, area);

    /// <summary>PNG of the chosen area, or <c>null</c> when that area is empty (nothing painted / no frame).</summary>
    public byte[]? ExportPng(ExportArea area) => InfiniteExport.Png(Surface, AreaOf(area));

    public void Render(int width, int height, Span<byte> destination, bool bgra, Vector3 background) =>
        InfiniteRenderer.Render(Surface, Camera, width, height, destination, bgra, background, Frame);
}

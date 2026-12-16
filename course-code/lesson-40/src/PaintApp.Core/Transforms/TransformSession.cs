using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Transforms;

/// <summary>
/// Ctrl+T as the WINDOW sees it (lesson 32b, our design). Lesson 29 gave us the pointer rules (<see cref="FreeTransformController"/>) and
/// lesson 21b the pixels (<see cref="LayerTransform"/>). This class glues them so a host has ONE object per session and no pixel code:
///   • every operation returns the canvas rectangle that changed on the layer, so the host refreshes only that rectangle;
///   • a live preview is written on the layer and taken back exactly (<see cref="TransformPreview"/>), Cancel leaves the pixels byte-for-byte as they were;
///   • Commit puts the original back first and lets <see cref="LayerTransform.Commit"/> write once, so it is ONE document undo step.
/// No WPF here, so every rule is a unit test.
/// </summary>
public sealed class TransformSession
{
    private readonly LayerTransform _transform;
    private readonly TransformPreview _preview;
    private readonly FreeTransformController _controller;

    private TransformSession(LayerTransform transform, ILayerSurface surface, SurfaceRowOrder order)
    {
        _transform = transform;
        _preview = new TransformPreview(surface, order);
        _controller = new FreeTransformController(transform);
    }

    /// <summary>Null when there is nothing to lift (a layer without pixels, or an empty selection).</summary>
    public static TransformSession? Begin(ILayerSurface surface, SurfaceRowOrder order, SelectionMask? selection, ResampleMode mode = ResampleMode.Bilinear)
    {
        // Without a selection the box is the DRAWING (content bounds + a 2 px transparent margin so bilinear/bicubic edges match a whole-canvas lift).
        PixelRect? region = null;
        if (selection is null)
        {
            PixelRect content = ContentBounds.Of(surface, order);
            if (content.IsEmpty) return null;
            region = content.Inflate(2).Intersect(new PixelRect(0, 0, surface.Width, surface.Height));
        }

        LayerTransform? transform = LayerTransform.Begin(surface, order, selection, region);
        if (transform is null) return null;
        transform.Mode = mode;
        return new TransformSession(transform, surface, order);
    }

    public FreeTransformController Controller => _controller;

    public bool IsOpen { get; private set; } = true;

    public PixelRect SourceRect => _transform.SourceRect;

    public bool IsDragging => _controller.IsDragging;

    public bool HasChanged => _controller.HasChanged;

    private PixelRect Refresh() => IsOpen ? _preview.Update(_transform) : PixelRect.Empty;

    // ───────────── pointer ─────────────

    /// <summary>True when the press hit a handle, the box or the rotate ring (the host then captures the pointer).</summary>
    public bool PointerDown(double x, double y, double zoom) => IsOpen && _controller.PointerDown(x, y, zoom);

    /// <summary>The host calls this at most once per frame with the LAST pointer position; the math depends only on that position.</summary>
    public PixelRect PointerMove(double x, double y, TransformModifiers mods)
    {
        if (!IsOpen || !_controller.IsDragging) return PixelRect.Empty;
        _controller.PointerMove(x, y, mods);
        return Refresh();
    }

    /// <summary>Releasing re-renders once with the user's resampling mode (the drag used Nearest).</summary>
    public PixelRect PointerUp()
    {
        if (!IsOpen || !_controller.IsDragging) return PixelRect.Empty;
        _controller.PointerUp();
        return Refresh();
    }

    /// <summary>Esc during a drag: back to the state at the start of the drag.</summary>
    public PixelRect CancelDrag()
    {
        if (!IsOpen || !_controller.IsDragging) return PixelRect.Empty;
        _controller.CancelDrag();
        return Refresh();
    }

    public TransformCursor CursorAt(double x, double y, double zoom)
    {
        if (!IsOpen) return TransformCursor.Arrow;
        TransformHandle handle = _controller.IsDragging ? _controller.ActiveHandle : _controller.HitTest(x, y, zoom);
        return TransformCursors.For(handle, _controller.Matrix);
    }

    public TransformOverlay Overlay(double zoom) => new(
        _controller.Corners(),
        [.. _controller.VisibleHandles(zoom).Select(h => { (double x, double y) = _controller.HandlePoint(h); return new HandleMark(h, x, y); })],
        _controller.PivotCanvas);

    // ───────────── commands without a pointer ─────────────

    /// <summary>Arrow keys. Plain = 1 canvas pixel, Shift = 10 (our design).</summary>
    public PixelRect Nudge(int dx, int dy)
    {
        if (!IsOpen || _controller.IsDragging || (dx == 0 && dy == 0)) return PixelRect.Empty;
        (double x, double y) = _controller.PivotCanvas;
        _controller.MovePivotTo(x + dx, y + dy);
        return Refresh();
    }

    public PixelRect Flip(bool horizontal)
    {
        if (!IsOpen || _controller.IsDragging) return PixelRect.Empty;
        _controller.Flip(horizontal);
        return Refresh();
    }

    /// <summary>The options-bar boxes. False (and nothing changed) when the numbers are not usable.</summary>
    public bool TrySetParts(AffineParts parts, out PixelRect dirty)
    {
        dirty = PixelRect.Empty;
        if (!IsOpen || !_controller.SetParts(parts)) return false;
        dirty = Refresh();
        return true;
    }

    public PixelRect SetPivotCanvas(double x, double y)
    {
        if (!IsOpen || _controller.IsDragging) return PixelRect.Empty;
        _controller.MovePivotTo(x, y);
        return Refresh();
    }

    public PixelRect SetMode(ResampleMode mode)
    {
        if (!IsOpen) return PixelRect.Empty;
        _controller.FinalMode = mode;
        return Refresh();
    }

    public PixelRect UndoStep()
    {
        if (!IsOpen || !_controller.UndoStep()) return PixelRect.Empty;
        return Refresh();
    }

    public PixelRect RedoStep()
    {
        if (!IsOpen || !_controller.RedoStep()) return PixelRect.Empty;
        return Refresh();
    }

    // ───────────── end of the session ─────────────

    /// <summary>
    /// Enter. <paramref name="dirty"/> is everything the host must redraw (the lifted area, the transformed area, and any preview).
    /// Returns false when the matrix is the identity: nothing is written, no undo step is pushed, and the session is still closed.
    /// </summary>
    public bool Commit(UndoStack history, SelectionState? selection, out PixelRect dirty)
    {
        dirty = PixelRect.Empty;
        if (!IsOpen) return false;
        IsOpen = false;

        dirty = _preview.Restore();                       // Commit renders from the layer: it must hold the ORIGINAL again
        PixelRect area = _transform.SourceRect.Union(_transform.Footprint);
        bool changed = _controller.Commit(history, selection);
        if (changed) dirty = dirty.Union(area);
        return changed;
    }

    /// <summary>Esc. The original pixels are back byte-for-byte; the returned rectangle is what the host must redraw.</summary>
    public PixelRect Cancel()
    {
        if (!IsOpen) return PixelRect.Empty;
        IsOpen = false;
        PixelRect dirty = _preview.Restore();
        _controller.Cancel();
        return dirty;
    }

    /// <summary>The status-bar text while the handles are visible, e.g. "W 120%  H 80%  ∠ 15°  skew 0°  at 640, 360".</summary>
    public string Describe()
    {
        (double px, double py) = _controller.PivotCanvas;
        if (!_controller.TryGetParts(out AffineParts p)) return "The box is collapsed — drag a handle outwards.";
        return $"W {TransformFields.Percent(p.ScaleX)}%  H {TransformFields.Percent(p.ScaleY)}%  ∠ {TransformFields.Degrees(p.RotationDegrees)}°  skew {TransformFields.Degrees(TransformFields.SkewDegrees(p))}°  at {Math.Round(px)}, {Math.Round(py)}";
    }
}

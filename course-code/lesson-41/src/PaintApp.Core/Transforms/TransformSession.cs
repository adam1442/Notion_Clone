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
/// <summary>Lesson 41: which tool the handles belong to. Free is the affine Ctrl+T of lessons 29/32b.</summary>
public enum TransformKind
{
    Free,
    Distort,
    Perspective,
    Warp,
}

public sealed class TransformSession
{
    private readonly LayerTransform _transform;
    private readonly TransformPreview _preview;
    private readonly FreeTransformController _controller;
    private QuadController? _quad;
    private WarpController? _warp;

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

    public bool IsDragging => Kind switch
    {
        TransformKind.Distort or TransformKind.Perspective => _quad!.IsDragging,
        TransformKind.Warp => _warp!.IsDragging,
        _ => _controller.IsDragging,
    };

    public bool HasChanged => Kind switch
    {
        TransformKind.Distort or TransformKind.Perspective => _quad!.HasChanged,
        TransformKind.Warp => _warp!.HasChanged,
        _ => _controller.HasChanged,
    };

    /// <summary>Lesson 41: which tool the handles belong to. Changed with <see cref="SetKind"/>.</summary>
    public TransformKind Kind { get; private set; } = TransformKind.Free;

    private IPixelWarp? CurrentWarp() => Kind switch
    {
        TransformKind.Distort or TransformKind.Perspective => _quad!.CreateWarp(),
        TransformKind.Warp => _warp!.CreateWarp(),
        _ => null,
    };

    private PixelRect Refresh()
    {
        if (!IsOpen) return PixelRect.Empty;
        _transform.Warp = CurrentWarp();           // null for Free: the affine path
        return _preview.Update(_transform);
    }

    // ───────────── pointer ─────────────

    /// <summary>True when the press hit a handle, the box or the rotate ring (the host then captures the pointer).</summary>
    public bool PointerDown(double x, double y, double zoom)
    {
        if (!IsOpen) return false;
        switch (Kind)
        {
            case TransformKind.Free:
                return _controller.PointerDown(x, y, zoom);
            case TransformKind.Warp:
                if (!_warp!.PointerDown(x, y, zoom)) return false;
                break;
            default:
                if (!_quad!.PointerDown(x, y, zoom)) return false;
                break;
        }

        _transform.Mode = ResampleMode.Nearest;     // cheap while dragging; Free does the same inside its controller
        return true;
    }

    /// <summary>The host calls this at most once per frame with the LAST pointer position; the math depends only on that position.</summary>
    public PixelRect PointerMove(double x, double y, TransformModifiers mods)
    {
        if (!IsOpen || !IsDragging) return PixelRect.Empty;
        switch (Kind)
        {
            case TransformKind.Free: _controller.PointerMove(x, y, mods); break;
            case TransformKind.Warp: _warp!.PointerMove(x, y, mods); break;
            default: _quad!.PointerMove(x, y, mods); break;
        }

        return Refresh();
    }

    /// <summary>Releasing re-renders once with the user's resampling mode (the drag used Nearest).</summary>
    public PixelRect PointerUp()
    {
        if (!IsOpen || !IsDragging) return PixelRect.Empty;
        switch (Kind)
        {
            case TransformKind.Free: _controller.PointerUp(); break;
            case TransformKind.Warp: _warp!.PointerUp(); _transform.Mode = _controller.FinalMode; break;
            default: _quad!.PointerUp(); _transform.Mode = _controller.FinalMode; break;
        }

        return Refresh();
    }

    /// <summary>Esc during a drag: back to the state at the start of the drag.</summary>
    public PixelRect CancelDrag()
    {
        if (!IsOpen || !IsDragging) return PixelRect.Empty;
        switch (Kind)
        {
            case TransformKind.Free: _controller.CancelDrag(); break;
            case TransformKind.Warp: _warp!.CancelDrag(); _transform.Mode = _controller.FinalMode; break;
            default: _quad!.CancelDrag(); _transform.Mode = _controller.FinalMode; break;
        }

        return Refresh();
    }

    public TransformCursor CursorAt(double x, double y, double zoom)
    {
        if (!IsOpen) return TransformCursor.Arrow;
        switch (Kind)
        {
            case TransformKind.Warp:
                WarpHit hit = _warp!.IsDragging ? _warp.Active : _warp.HitTest(x, y, zoom);
                return hit.Kind switch
                {
                    WarpHitKind.Control => TransformCursor.Pivot,     // the cross: a point to pull
                    WarpHitKind.Body => TransformCursor.Move,
                    _ => TransformCursor.Arrow,
                };
            case TransformKind.Free:
                TransformHandle handle = _controller.IsDragging ? _controller.ActiveHandle : _controller.HitTest(x, y, zoom);
                return TransformCursors.For(handle, _controller.Matrix);
            default:
                TransformHandle h = _quad!.IsDragging ? _quad.ActiveHandle : _quad.HitTest(x, y, zoom);
                return TransformCursors.For(h, Affine2.Identity);
        }
    }

    public TransformOverlay Overlay(double zoom)
    {
        switch (Kind)
        {
            case TransformKind.Warp:
                return new TransformOverlay(
                    _warp!.Current.Outline(), [], _warp.Current.Corners.Centroid,
                    ShowPivot: false, Lines: _warp.Current.ControlNet(), ControlPoints: _warp.ControlPoints());
            case TransformKind.Free:
                return new TransformOverlay(
                    _controller.Corners(),
                    [.. _controller.VisibleHandles(zoom).Select(h => { (double x, double y) = _controller.HandlePoint(h); return new HandleMark(h, x, y); })],
                    _controller.PivotCanvas);
            default:
                Quad q = _quad!.Current;
                return new TransformOverlay(
                    [q.P0, q.P1, q.P2, q.P3],
                    [.. _quad.VisibleHandles().Select(h => { (double x, double y) = _quad.HandlePoint(h); return new HandleMark(h, x, y); })],
                    q.Centroid, ShowPivot: false);
        }
    }

    // ───────────── commands without a pointer ─────────────

    /// <summary>Arrow keys. Plain = 1 canvas pixel, Shift = 10 (our design). Every kind moves its whole shape.</summary>
    public PixelRect Nudge(int dx, int dy)
    {
        if (!IsOpen || IsDragging || (dx == 0 && dy == 0)) return PixelRect.Empty;
        bool moved;
        switch (Kind)
        {
            case TransformKind.Free:
                (double x, double y) = _controller.PivotCanvas;
                _controller.MovePivotTo(x + dx, y + dy);
                moved = true;
                break;
            case TransformKind.Warp: moved = _warp!.Nudge(dx, dy); break;
            default: moved = _quad!.Nudge(dx, dy); break;
        }

        return moved ? Refresh() : PixelRect.Empty;
    }

    /// <summary>Flip works in Free mode only (a mirrored quad or grid is a design question left to a later lesson).</summary>
    public PixelRect Flip(bool horizontal)
    {
        if (!IsOpen || IsDragging || Kind != TransformKind.Free) return PixelRect.Empty;
        _controller.Flip(horizontal);
        return Refresh();
    }

    /// <summary>The options-bar boxes (scale, angle, skew). Free mode only; false (and nothing changed) otherwise or when the numbers are not usable.</summary>
    public bool TrySetParts(AffineParts parts, out PixelRect dirty)
    {
        dirty = PixelRect.Empty;
        if (!IsOpen || Kind != TransformKind.Free || !_controller.SetParts(parts)) return false;
        dirty = Refresh();
        return true;
    }

    /// <summary>Scale / rotation / skew as the options bar shows them. False outside Free mode or while the box is collapsed.</summary>
    public bool TryGetParts(out AffineParts parts)
    {
        if (Kind == TransformKind.Free) return _controller.TryGetParts(out parts);
        parts = default;
        return false;
    }

    public (double X, double Y) PivotCanvas => Kind switch
    {
        TransformKind.Distort or TransformKind.Perspective => _quad!.Current.Centroid,
        TransformKind.Warp => _warp!.Current.Corners.Centroid,
        _ => _controller.PivotCanvas,
    };

    public PixelRect SetPivotCanvas(double x, double y)
    {
        if (!IsOpen || IsDragging || Kind != TransformKind.Free) return PixelRect.Empty;
        _controller.MovePivotTo(x, y);
        return Refresh();
    }

    public PixelRect SetMode(ResampleMode mode)
    {
        if (!IsOpen) return PixelRect.Empty;
        _controller.FinalMode = mode;
        if (!IsDragging) _transform.Mode = mode;
        return Refresh();
    }

    public ResampleMode FinalMode => _controller.FinalMode;

    public PixelRect UndoStep()
    {
        if (!IsOpen) return PixelRect.Empty;
        bool done = Kind switch
        {
            TransformKind.Distort or TransformKind.Perspective => _quad!.UndoStep(),
            TransformKind.Warp => _warp!.UndoStep(),
            _ => _controller.UndoStep(),
        };
        return done ? Refresh() : PixelRect.Empty;
    }

    public PixelRect RedoStep()
    {
        if (!IsOpen) return PixelRect.Empty;
        bool done = Kind switch
        {
            TransformKind.Distort or TransformKind.Perspective => _quad!.RedoStep(),
            TransformKind.Warp => _warp!.RedoStep(),
            _ => _controller.RedoStep(),
        };
        return done ? Refresh() : PixelRect.Empty;
    }

    /// <summary>Back to the untouched box in the current kind (one step inside the session). Distort, Perspective and Warp only.</summary>
    public PixelRect ResetShape()
    {
        if (!IsOpen || IsDragging) return PixelRect.Empty;
        bool done = Kind switch
        {
            TransformKind.Distort or TransformKind.Perspective => _quad!.Reset(),
            TransformKind.Warp => _warp!.Reset(),
            _ => false,
        };
        return done ? Refresh() : PixelRect.Empty;
    }

    /// <summary>
    /// The four corners of the box as it looks now, whatever the kind — the common currency of a kind switch. False for a Warp that was
    /// bent: its surface is not four points any more.
    /// </summary>
    private bool TryCurrentQuad(out Quad quad)
    {
        switch (Kind)
        {
            case TransformKind.Free:
                quad = Quad.Transform(_controller.Box, _controller.Matrix);
                return true;
            case TransformKind.Warp:
                quad = _warp!.Current.Corners;
                return _warp.Current.IsFlat();
            default:
                quad = _quad!.Current;
                return true;
        }
    }

    /// <summary>
    /// Switches between Free, Distort, Perspective and Warp (our rules). Free → anything is always possible (an affine box is a parallelogram).
    /// Distort ↔ Perspective keeps the quad. To go to Free or to Warp the quad must be a parallelogram (Free has no vanishing point;
    /// Warp starts from an affine net); to leave Warp its net must still be flat. When the rule fails nothing changes and false is returned.
    /// The step lists of the controllers belong to a kind and are rebuilt on a switch.
    /// </summary>
    public bool SetKind(TransformKind kind, out PixelRect dirty)
    {
        dirty = PixelRect.Empty;
        if (!IsOpen || IsDragging) return false;
        if (kind == Kind) return true;
        if (!TryCurrentQuad(out Quad quad)) return false;

        PixelRect box = _controller.Box;
        switch (kind)
        {
            case TransformKind.Free:
                if (!quad.TryToAffine(box, out Affine2 matrix) || !_controller.ReplaceMatrix(matrix)) return false;
                break;
            case TransformKind.Distort or TransformKind.Perspective:
                if (!QuadController.IsUsable(box, quad)) return false;
                QuadKind quadKind = kind == TransformKind.Perspective ? QuadKind.Perspective : QuadKind.Distort;
                if (Kind is TransformKind.Distort or TransformKind.Perspective) _quad!.Kind = quadKind;
                else _quad = new QuadController(box, quad, quadKind);
                break;
            default:
                if (!quad.IsParallelogram()) return false;
                _warp = new WarpController(box, WarpGrid.FromQuad(quad));
                break;
        }

        Kind = kind;
        dirty = Refresh();
        return true;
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
        _transform.Warp = CurrentWarp();
        PixelRect area = _transform.SourceRect.Union(_transform.Footprint);
        bool changed = Kind == TransformKind.Free ? _controller.Commit(history, selection) : CommitWarp(history, selection);
        if (changed) dirty = dirty.Union(area);
        return changed;
    }

    private bool CommitWarp(UndoStack history, SelectionState? selection)
    {
        if (IsDragging) PointerUp();
        _transform.Mode = _controller.FinalMode;
        return _transform.Commit(history, selection, Kind.ToString());
    }

    /// <summary>Esc. The original pixels are back byte-for-byte; the returned rectangle is what the host must redraw.</summary>
    public PixelRect Cancel()
    {
        if (!IsOpen) return PixelRect.Empty;
        IsOpen = false;
        PixelRect dirty = _preview.Restore();
        _transform.Warp = null;
        _controller.Cancel();
        return dirty;
    }

    /// <summary>The status-bar text while the handles are visible, e.g. "W 120%  H 80%  ∠ 15°  skew 0°  at 640, 360".</summary>
    public string Describe()
    {
        static string F((double X, double Y) p) => FormattableString.Invariant($"{Math.Round(p.X, 1)}, {Math.Round(p.Y, 1)}");
        switch (Kind)
        {
            case TransformKind.Distort or TransformKind.Perspective:
                Quad q = _quad!.Current;
                return $"{Kind}: TL {F(q.P0)}  TR {F(q.P1)}  BR {F(q.P2)}  BL {F(q.P3)}";
            case TransformKind.Warp:
                return _warp!.HasChanged ? "Warp: drag the round points; Ctrl+Z steps back." : "Warp: drag a round point, or the surface to move it all.";
            default:
                return DescribeFree();
        }
    }

    private string DescribeFree()
    {
        (double px, double py) = _controller.PivotCanvas;
        if (!_controller.TryGetParts(out AffineParts p)) return "The box is collapsed — drag a handle outwards.";
        return $"W {TransformFields.Percent(p.ScaleX)}%  H {TransformFields.Percent(p.ScaleY)}%  ∠ {TransformFields.Degrees(p.RotationDegrees)}°  skew {TransformFields.Degrees(TransformFields.SkewDegrees(p))}°  at {Math.Round(px)}, {Math.Round(py)}";
    }
}

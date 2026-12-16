using System.Numerics;
using PaintApp.Core.App;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;
using PaintApp.Core.History;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Infinite;

public readonly record struct InfiniteOutcome(StrokeCommitStatus Status, IHistoryCommand? Command, PixelRect WorldDirty);

/// <summary>
/// Lesson 36: one stroke on an <see cref="InfiniteSurface"/> using the EXISTING <see cref="CpuStrokeRunner"/> without changing it.
/// Trick: the runner needs a surface with a Width and a Height, so we give it a <see cref="WindowSurface"/> and translate the input points
/// by −window origin on the way in and the touched rectangles by +window origin on the way out.
///
///   world point ──(− window.X, − window.Y)──► runner (window-local coordinates) ──► window ──► tiles of the infinite surface
///   touched rect (local) ──(+ window.X, + window.Y)──► world rect for the screen
///
/// The window is fixed for the whole stroke (the buffer cannot grow while the pen moves); a point outside it is clipped by the engine.
/// Known limits (debts in the lesson): the stroke's symmetry axes, texture anchoring and the selection are defined in document coordinates,
/// so this runner starts the stroke without a selection and with the brush as it is; a textured brush's pattern is anchored to the window.
/// </summary>
public sealed class InfiniteStrokeRunner
{
    private readonly CpuStrokeRunner _runner = new();
    private WindowSurface? _window;

    public InfiniteStrokeRunner() => _runner.DabTouched += OnDabTouched;

    public bool IsActive => _runner.IsActive;

    /// <summary>The world rectangle of the running stroke's window (empty when idle).</summary>
    public PixelRect Window => _window?.World ?? PixelRect.Empty;

    public ulong Seed => _runner.Seed;

    public int Parallelism
    {
        get => _runner.Parallelism;
        set => _runner.Parallelism = value;
    }

    /// <summary>Raised for every dab with the WORLD rectangle it touched (clipped to the window).</summary>
    public event Action<PixelRect>? WorldDabTouched;

    public StrokeCommitStatus Begin(InfiniteSurface surface, PixelRect window, BrushSettings brush, StrokePoint first, ulong? seed = null)
    {
        if (IsActive) throw new InvalidOperationException("A stroke is already running.");
        _window = surface.Window(window);
        var layer = new Layer(Guid.Empty, "Infinite stroke window", _window);
        StrokeCommitStatus status = _runner.Begin(layer, brush, ToLocal(first), null, seed);
        if (status != StrokeCommitStatus.Committed) _window = null;
        return status;
    }

    public PixelRect Extend(IEnumerable<StrokePoint> worldPoints) => ToWorld(_runner.Extend(worldPoints.Select(ToLocal)));

    public PixelRect Tick(float seconds) => ToWorld(_runner.Tick(seconds));

    public InfiniteOutcome End()
    {
        StrokeOutcome outcome = _runner.End();
        InfiniteOutcome result = new(outcome.Status, outcome.Command, ToWorld(outcome.Dirty));
        _window = null;
        return result;
    }

    /// <summary>Abandons the stroke and restores the pixels; returns the world rectangle that changed back.</summary>
    public PixelRect Cancel()
    {
        PixelRect dirty = ToWorld(_runner.Cancel());
        _window = null;
        return dirty;
    }

    private StrokePoint ToLocal(StrokePoint p) =>
        _window is null ? p : p with { Position = p.Position - new Vector2(_window.World.X, _window.World.Y) };

    private PixelRect ToWorld(PixelRect local) => _window is null || local.IsEmpty ? PixelRect.Empty : _window.ToWorld(local);

    private void OnDabTouched(PixelRect local)
    {
        if (_window is not null) WorldDabTouched?.Invoke(_window.ToWorld(local));
    }
}

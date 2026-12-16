using System.Numerics;
using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

/// <summary>
/// What the UI talks to: raw pointer samples in, dabs out. Order of work: input filters (<see cref="IInputFilter"/>) -> stabilizer ->
/// <see cref="StrokeInterpolator"/> (spacing + dab pipeline) -> symmetry (copies). <see cref="Tick"/> adds held dabs over time.
/// With default settings and no hook parameters it behaves exactly like the bare interpolator.
/// </summary>
public sealed class StrokeSession
{
    private const int MaxHeldDabsPerTick = 32;
    private const float MovedSquared = 0.25f; // the pointer "moved" when a sample is more than 0.5 px away from the previous one

    private readonly StrokeInterpolator _interpolator = new();
    private PositionStabilizer _stabilizer;
    private Vector2 _lastRaw;
    private float _idle;   // seconds without pointer movement
    private float _owed;   // fraction of a held dab that is already due

    /// <summary>Read live: change it between strokes (changing it mid-stroke is allowed but gives a visible jump).</summary>
    public StrokeAssist Assist { get; set; } = new();

    public bool IsActive => _interpolator.IsActive;

    public ulong Seed => _interpolator.Seed;

    public void Begin(StrokePoint start, BrushSettings brush, List<Dab> output, ulong? seed = null)
    {
        start = ApplyInputFilters(start, brush);
        _stabilizer.Reset(start);
        _lastRaw = start.Position;
        _idle = 0f;
        _owed = 0f;
        int from = output.Count;
        _interpolator.Begin(start, brush, output, seed);
        SymmetryMath.Expand(output, from, Assist);
    }

    public void Extend(StrokePoint raw, BrushSettings brush, List<Dab> output)
    {
        if (!_interpolator.IsActive) return;
        raw = ApplyInputFilters(raw, brush);
        if (Vector2.DistanceSquared(raw.Position, _lastRaw) > MovedSquared)
        {
            _idle = 0f;
            _owed = 0f;
        }

        _lastRaw = raw.Position;
        StrokePoint smoothed = _stabilizer.Next(raw, Assist.SmoothingLength);
        int from = output.Count;
        _interpolator.Extend(smoothed, brush, output);
        SymmetryMath.Expand(output, from, Assist);
    }

    /// <summary>
    /// Advances time by <paramref name="seconds"/> while the stroke is active. If the brush has an enabled <see cref="IHeldDabSource"/>
    /// and the pointer has been still for longer than its delay, dabs are emitted at the current position (at most
    /// <see cref="MaxHeldDabsPerTick"/> per call). Returns the number of dabs added (before symmetry copies).
    /// </summary>
    public int Tick(float seconds, BrushSettings brush, List<Dab> output)
    {
        if (!_interpolator.IsActive || !(seconds > 0f)) return 0;

        IHeldDabSource? source = null;
        IReadOnlyList<IHeldDabSource> sources = brush.Parameters.With<IHeldDabSource>();
        for (int i = 0; i < sources.Count && source is null; i++)
        {
            if (sources[i].Enabled) source = sources[i];
        }

        _idle += seconds;
        if (source is null || source.RatePerSecond <= 0f) return 0;

        float pastDelay = _idle - source.DelaySeconds;
        if (pastDelay <= 0f) return 0;

        _owed += MathF.Min(seconds, pastDelay) * source.RatePerSecond;
        int count = Math.Min((int)_owed, MaxHeldDabsPerTick);
        _owed = MathF.Min(_owed - count, 1f); // after a long stall do not pay back a burst of dabs

        int from = output.Count;
        for (int i = 0; i < count; i++) _interpolator.EmitHeld(brush, output);
        SymmetryMath.Expand(output, from, Assist);
        return count;
    }

    /// <summary>Ends the stroke; with <see cref="StrokeAssist.CatchUp"/> the last raw point is still reached (may add dabs).</summary>
    public void End(BrushSettings brush, List<Dab> output)
    {
        if (_interpolator.IsActive && Assist.CatchUp && _stabilizer.Lag > 0.01f)
        {
            int from = output.Count;
            _interpolator.Extend(_stabilizer.LastRaw, brush, output);
            SymmetryMath.Expand(output, from, Assist);
        }

        _interpolator.End();
    }

    private static StrokePoint ApplyInputFilters(StrokePoint point, BrushSettings brush)
    {
        IReadOnlyList<IInputFilter> filters = brush.Parameters.With<IInputFilter>();
        for (int i = 0; i < filters.Count; i++)
        {
            if (filters[i].Enabled) point = filters[i].Filter(point);
        }

        return point;
    }
}

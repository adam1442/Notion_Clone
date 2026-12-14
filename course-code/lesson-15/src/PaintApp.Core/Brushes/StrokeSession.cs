using PaintApp.Core.Brushes.Assist;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

/// <summary>
/// What the UI talks to: raw pointer samples in, dabs out. Order of work: stabilizer (smooth the position) ->
/// <see cref="StrokeInterpolator"/> (spacing + dab pipeline) -> symmetry (copies). With default <see cref="Assist"/> it behaves exactly like the bare interpolator.
/// </summary>
public sealed class StrokeSession
{
    private readonly StrokeInterpolator _interpolator = new();
    private PositionStabilizer _stabilizer;

    /// <summary>Read live: change it between strokes (changing it mid-stroke is allowed but gives a visible jump).</summary>
    public StrokeAssist Assist { get; set; } = new();

    public bool IsActive => _interpolator.IsActive;

    public ulong Seed => _interpolator.Seed;

    public void Begin(StrokePoint start, BrushSettings brush, List<Dab> output, ulong? seed = null)
    {
        _stabilizer.Reset(start);
        int from = output.Count;
        _interpolator.Begin(start, brush, output, seed);
        SymmetryMath.Expand(output, from, Assist);
    }

    public void Extend(StrokePoint raw, BrushSettings brush, List<Dab> output)
    {
        if (!_interpolator.IsActive) return;
        StrokePoint smoothed = _stabilizer.Next(raw, Assist.SmoothingLength);
        int from = output.Count;
        _interpolator.Extend(smoothed, brush, output);
        SymmetryMath.Expand(output, from, Assist);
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
}

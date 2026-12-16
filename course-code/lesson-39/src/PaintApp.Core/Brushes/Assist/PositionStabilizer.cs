using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes.Assist;

/// <summary>
/// Path smoothing (stabilizer). The smoothed point chases the raw pointer: on every raw sample that moved by d pixels it
/// covers the fraction <c>a = 1 - exp(-d / L)</c> of the remaining gap. Our design, not Photoshop's "Smoothing" algorithm (not publicly specified).
/// Properties: L = 0 is the identity; a stationary pointer never moves the brush (d = 0 gives a = 0);
/// the result depends on the arc length of the raw path, only weakly on how finely it is sampled;
/// on a straight path the steady-state lag is d / (exp(d / L) - 1), always below L.
/// </summary>
public struct PositionStabilizer
{
    private StrokePoint _smoothed;
    private StrokePoint _raw;

    public readonly StrokePoint Smoothed => _smoothed;

    public readonly StrokePoint LastRaw => _raw;

    /// <summary>Distance in pixels between the last raw point and the smoothed point.</summary>
    public readonly float Lag => (_raw.Position - _smoothed.Position).Length();

    public void Reset(StrokePoint start)
    {
        _smoothed = start;
        _raw = start;
    }

    /// <summary>Feeds a raw sample; pressure, tilt and rotation pass through unchanged, only the position is smoothed.</summary>
    public StrokePoint Next(StrokePoint raw, float length)
    {
        float distance = (raw.Position - _raw.Position).Length();
        _raw = raw;

        if (length <= 0f)
        {
            _smoothed = raw;
            return raw;
        }

        float a = 1f - MathF.Exp(-distance / length);
        _smoothed = raw with { Position = _smoothed.Position + (raw.Position - _smoothed.Position) * a };
        return _smoothed;
    }
}

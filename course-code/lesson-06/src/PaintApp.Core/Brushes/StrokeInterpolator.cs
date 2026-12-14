using System.Numerics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

/// <summary>Converts sparse pointer samples into evenly spaced dabs (and runs them through the brush's parameter pipeline).</summary>
public sealed class StrokeInterpolator
{
    private StrokePoint _last;
    private float _untilNextDab;
    private float _direction;   // radians; direction of the latest non-empty segment
    private float _distance;    // arc length from the stroke start to _last
    private long _index;        // next dab number
    private DabRandom _random;

    public bool IsActive { get; private set; }

    /// <summary>Seed of the current (or last) stroke. Store it with the stroke to replay it exactly.</summary>
    public ulong Seed => _random.Seed;

    public void Begin(Vector2 start, BrushSettings brush, List<Dab> output, ulong? seed = null) =>
        Begin(new StrokePoint(start), brush, output, seed);

    public void Extend(Vector2 to, BrushSettings brush, List<Dab> output) =>
        Extend(new StrokePoint(to), brush, output);

    public void Begin(StrokePoint start, BrushSettings brush, List<Dab> output, ulong? seed = null)
    {
        IsActive = true;
        _last = start;
        _direction = 0f;
        _distance = 0f;
        _index = 0;
        _random = new DabRandom(seed ?? (ulong)Random.Shared.NextInt64());

        float diameter = Emit(start, 0f, brush, output);
        _untilNextDab = brush.SpacingFor(diameter);
    }

    public void Extend(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;

        Vector2 delta = to.Position - _last.Position;
        float length = delta.Length();
        if (length <= 1e-6f)
        {
            _last = _last with { Pressure = to.Pressure, Tilt = to.Tilt, Rotation = to.Rotation };
            return;
        }

        Vector2 direction = delta / length;
        _direction = MathF.Atan2(delta.Y, delta.X);
        float travelled = 0f;

        while (length - travelled >= _untilNextDab)
        {
            travelled += _untilNextDab;
            float t = travelled / length;

            var point = new StrokePoint(
                _last.Position + direction * travelled,
                float.Lerp(_last.Pressure, to.Pressure, t),
                float.Lerp(_last.Tilt, to.Tilt, t),
                float.Lerp(_last.Rotation, to.Rotation, t));

            float diameter = Emit(point, _distance + travelled, brush, output);
            _untilNextDab = brush.SpacingFor(diameter);
        }

        _untilNextDab -= length - travelled;
        _distance += length;
        _last = to;
    }

    public void End() => IsActive = false;

    private float Emit(StrokePoint point, float distance, BrushSettings brush, List<Dab> output)
    {
        var context = new DabContext(point, _direction, distance, _index++, _random);
        return DabPipeline.Emit(brush, in context, output);
    }
}

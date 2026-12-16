using System.Numerics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Tip;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

/// <summary>Converts sparse pointer samples into evenly spaced dabs (and runs them through the brush's parameter pipeline).</summary>
public sealed class StrokeInterpolator
{
    private const float SmoothStepLength = 3f; // px per sub-segment of a smoothed segment
    private const int MaxSmoothSteps = 64;

    private StrokePoint _last;
    private float _untilNextDab;
    private float _direction;   // radians; direction of the latest non-empty segment
    private float _distance;    // arc length from the stroke start to _last
    private long _index;        // next dab number
    private DabRandom _random;
    private Vector2 _previousDirection;
    private bool _hasPreviousDirection;
    private InitialDirectionTracker _initial;   // lesson 43: direction of the first pixels of the stroke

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
        _hasPreviousDirection = false;
        _initial.Reset();
        _random = new DabRandom(seed ?? (ulong)Random.Shared.NextInt64());

        float diameter = Emit(start, 0f, brush, output);
        _untilNextDab = brush.SpacingFor(diameter);
    }

    public void Extend(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;

        if (brush.Parameters.TryGet<TipShape>() is { Interpolation: PathInterpolation.Smooth })
            ExtendSmooth(to, brush, output);
        else
            Walk(to, brush, output);
    }

    public void End() => IsActive = false;

    /// <summary>Emits one dab at the last pointer position without moving (build-up / airbrush). It has its own index, so its random numbers are new.</summary>
    public void EmitHeld(BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;
        Emit(_last, _distance, brush, output);
    }

    /// <summary>Hermite curve from the last point to <paramref name="to"/>; the start tangent is the previous segment's direction.</summary>
    private void ExtendSmooth(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        StrokePoint from = _last;
        Vector2 chord = to.Position - from.Position;
        float length = chord.Length();
        if (length <= 1e-6f)
        {
            Walk(to, brush, output);
            return;
        }

        Vector2 current = chord / length;
        Vector2 previous = _hasPreviousDirection ? _previousDirection : current;
        int steps = Math.Clamp((int)MathF.Ceiling(length / SmoothStepLength), 1, MaxSmoothSteps);

        for (int i = 1; i <= steps; i++)
        {
            float t = i / (float)steps;
            StrokePoint sample = i == steps
                ? to
                : new StrokePoint(
                    PathSmoothing.Hermite(from.Position, previous * length, to.Position, current * length, t),
                    float.Lerp(from.Pressure, to.Pressure, t),
                    float.Lerp(from.Tilt, to.Tilt, t),
                    AngleMath.Lerp(from.Rotation, to.Rotation, t),
                    float.Lerp(from.Wheel, to.Wheel, t));
            Walk(sample, brush, output);
        }

        _previousDirection = current;
        _hasPreviousDirection = true;
    }

    /// <summary>Places dabs along the straight segment from the last point to <paramref name="to"/>.</summary>
    private void Walk(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        Vector2 delta = to.Position - _last.Position;
        float length = delta.Length();
        if (length <= 1e-6f)
        {
            _last = _last with { Pressure = to.Pressure, Tilt = to.Tilt, Rotation = to.Rotation, Wheel = to.Wheel };
            return;
        }

        Vector2 direction = delta / length;
        _direction = MathF.Atan2(delta.Y, delta.X);
        _initial.Observe(_direction, _distance + length);
        float travelled = 0f;

        while (length - travelled >= _untilNextDab)
        {
            travelled += _untilNextDab;
            float t = travelled / length;

            var point = new StrokePoint(
                _last.Position + direction * travelled,
                float.Lerp(_last.Pressure, to.Pressure, t),
                float.Lerp(_last.Tilt, to.Tilt, t),
                AngleMath.Lerp(_last.Rotation, to.Rotation, t),
                float.Lerp(_last.Wheel, to.Wheel, t));

            float diameter = Emit(point, _distance + travelled, brush, output);
            _untilNextDab = brush.SpacingFor(diameter);
        }

        _untilNextDab -= length - travelled;
        _distance += length;
        _last = to;
    }

    private float Emit(StrokePoint point, float distance, BrushSettings brush, List<Dab> output)
    {
        var context = new DabContext(point, _direction, distance, _index++, _random, InitialDirection: _initial.Direction);
        return DabPipeline.Emit(brush, in context, output);
    }
}

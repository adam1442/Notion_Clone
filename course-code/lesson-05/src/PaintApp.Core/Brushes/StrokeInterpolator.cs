using System.Numerics;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

/// <summary>Converts sparse pointer samples into evenly spaced dabs.</summary>
public sealed class StrokeInterpolator
{
    private StrokePoint _last;
    private float _untilNextDab;

    public bool IsActive { get; private set; }

    public void Begin(Vector2 start, BrushSettings brush, List<Dab> output) =>
        Begin(new StrokePoint(start), brush, output);

    public void Extend(Vector2 to, BrushSettings brush, List<Dab> output) =>
        Extend(new StrokePoint(to), brush, output);

    public void Begin(StrokePoint start, BrushSettings brush, List<Dab> output)
    {
        IsActive = true;
        _last = start;

        float diameter = brush.DiameterAt(start.Pressure);
        output.Add(new Dab(start.Position, diameter, brush.FlowAt(start.Pressure)));
        _untilNextDab = brush.SpacingFor(diameter);
    }

    public void Extend(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;

        Vector2 delta = to.Position - _last.Position;
        float length = delta.Length();
        if (length <= 1e-6f)
        {
            _last = _last with { Pressure = to.Pressure };
            return;
        }

        Vector2 direction = delta / length;
        float travelled = 0f;

        while (length - travelled >= _untilNextDab)
        {
            travelled += _untilNextDab;

            float pressure = float.Lerp(_last.Pressure, to.Pressure, travelled / length);
            float diameter = brush.DiameterAt(pressure);
            output.Add(new Dab(_last.Position + direction * travelled, diameter, brush.FlowAt(pressure)));

            _untilNextDab = brush.SpacingFor(diameter);
        }

        _untilNextDab -= length - travelled;
        _last = to;
    }

    public void End() => IsActive = false;
}

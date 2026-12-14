using System.Numerics;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes;

/// <summary>Converts sparse pointer samples into evenly spaced dabs.</summary>
public sealed class StrokeInterpolator
{
    private StrokePoint _last;
    private float _untilNextDab;

    public bool IsActive { get; private set; }

    // ---- compatible overloads (lesson 2 API): a mouse sample has full pressure ----
    public void Begin(Vector2 start, BrushSettings brush, List<Dab> output) =>
        Begin(new StrokePoint(start), brush, output);

    public void Extend(Vector2 to, BrushSettings brush, List<Dab> output) =>
        Extend(new StrokePoint(to), brush, output);

    // ---- lesson 4 API ----
    public void Begin(StrokePoint start, BrushSettings brush, List<Dab> output)
    {
        IsActive = true;
        _last = start;

        float diameter = brush.DiameterAt(start.Pressure);
        output.Add(new Dab(start.Position, diameter));
        _untilNextDab = brush.SpacingFor(diameter);
    }

    public void Extend(StrokePoint to, BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;

        Vector2 delta = to.Position - _last.Position;
        float length = delta.Length();
        if (length <= 1e-6f)
        {
            _last = _last with { Pressure = to.Pressure }; // pen pressed harder without moving
            return;
        }

        Vector2 direction = delta / length;
        float travelled = 0f;

        while (length - travelled >= _untilNextDab)
        {
            travelled += _untilNextDab;

            float pressure = float.Lerp(_last.Pressure, to.Pressure, travelled / length);
            float diameter = brush.DiameterAt(pressure);
            output.Add(new Dab(_last.Position + direction * travelled, diameter));

            _untilNextDab = brush.SpacingFor(diameter);
        }

        _untilNextDab -= length - travelled; // carry the remainder into the next segment
        _last = to;
    }

    public void End() => IsActive = false;
}

using System.Numerics;

namespace PaintApp.Core.Brushes;

/// <summary>Converts sparse pointer samples into evenly spaced dabs.</summary>
public sealed class StrokeInterpolator
{
    private Vector2 _last;
    private float _untilNextDab;

    public bool IsActive { get; private set; }

    public void Begin(Vector2 start, BrushSettings brush, List<Dab> output)
    {
        IsActive = true;
        _last = start;
        _untilNextDab = brush.SpacingInPixels;
        output.Add(new Dab(start, brush.Diameter));
    }

    public void Extend(Vector2 to, BrushSettings brush, List<Dab> output)
    {
        if (!IsActive) return;

        Vector2 delta = to - _last;
        float length = delta.Length();
        if (length <= 1e-6f) return;

        Vector2 direction = delta / length;
        float travelled = 0f;

        while (length - travelled >= _untilNextDab)
        {
            travelled += _untilNextDab;
            output.Add(new Dab(_last + direction * travelled, brush.Diameter));
            _untilNextDab = brush.SpacingInPixels;
        }

        _untilNextDab -= length - travelled; // carry the remainder into the next segment
        _last = to;
    }

    public void End() => IsActive = false;
}

using System.Numerics;

namespace PaintApp.Core.Brushes.Dynamics;

public enum CurvePreset
{
    Linear,
    EaseIn,
    EaseOut,
    SCurve,
}

/// <summary>Piecewise-linear map [0,1] -> [0,1] through sorted points (x strictly increasing, first x = 0, last x = 1). Immutable.</summary>
public sealed class ResponseCurve
{
    private readonly Vector2[] _points;

    private ResponseCurve(Vector2[] points) => _points = points;

    public static ResponseCurve Linear { get; } = new([new Vector2(0f, 0f), new Vector2(1f, 1f)]);

    public IReadOnlyList<Vector2> Points => _points;

    public static ResponseCurve FromPoints(IEnumerable<Vector2> points)
    {
        Vector2[] list = points.ToArray();
        if (list.Length < 2) throw new ArgumentException("At least two points are required.", nameof(points));
        if (list[0].X != 0f || list[^1].X != 1f) throw new ArgumentException("The curve must start at x = 0 and end at x = 1.", nameof(points));

        for (int i = 0; i < list.Length; i++)
        {
            if (list[i].Y < 0f || list[i].Y > 1f) throw new ArgumentException("y must be within 0..1.", nameof(points));
            if (i > 0 && list[i].X <= list[i - 1].X) throw new ArgumentException("x must be strictly increasing.", nameof(points));
        }
        return new ResponseCurve(list);
    }

    public static ResponseCurve Sampled(Func<float, float> f, int segments = 16)
    {
        var points = new Vector2[segments + 1];
        for (int i = 0; i <= segments; i++)
        {
            float x = i / (float)segments;
            points[i] = new Vector2(x, Math.Clamp(f(x), 0f, 1f));
        }
        return new ResponseCurve(points);
    }

    /// <summary>y = x^g (same family as PressureCurve of lesson 4; g is clamped to 0.1..4). Near x = 0 with g &lt; 1 the 16-segment approximation is coarse.</summary>
    public static ResponseCurve Gamma(float g) => Sampled(x => MathF.Pow(x, Math.Clamp(g, 0.1f, 4f)));

    public static ResponseCurve Preset(CurvePreset preset) => preset switch
    {
        CurvePreset.EaseIn => Sampled(x => x * x),
        CurvePreset.EaseOut => Sampled(x => 1f - (1f - x) * (1f - x)),
        CurvePreset.SCurve => Sampled(x => x * x * (3f - 2f * x)),
        _ => Linear,
    };

    public float Evaluate(float x)
    {
        x = Math.Clamp(x, 0f, 1f);
        for (int i = 1; i < _points.Length; i++)
        {
            if (x <= _points[i].X)
            {
                Vector2 a = _points[i - 1];
                Vector2 b = _points[i];
                return float.Lerp(a.Y, b.Y, (x - a.X) / (b.X - a.X));
            }
        }
        return _points[^1].Y;
    }
}

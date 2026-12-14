using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Preview;

public static class Figures07
{
    private static BrushSettings Brush(float diameter, float spacing, float hardness, Action<TipShape>? tip = null)
    {
        var brush = new BrushSettings { Diameter = diameter, Spacing = spacing, Hardness = hardness };
        tip?.Invoke(brush.Get<TipShape>());
        return brush;
    }

    private static readonly TipMask Star = TipMask.FromFunction(64, (x, y) =>
    {
        float angle = MathF.Atan2(y, x);
        float limit = 0.58f + 0.38f * MathF.Cos(5f * angle);
        return (limit - MathF.Sqrt(x * x + y * y)) / 0.08f;
    });

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l07-hardness", Brush(30, 0.08f, 1f), Brush(30, 0.08f, 0.2f), Paths.Wave());

            yield return new Figure("l07-square",
                Brush(30, 0.06f, 1f),
                Brush(30, 0.06f, 1f, t => { t.Kind = TipKind.Square; t.AngleDegrees = 30f; }),
                Paths.Wave());

            yield return new Figure("l07-roundness-angle",
                Brush(34, 0.05f, 1f),
                Brush(34, 0.05f, 1f, t => { t.Roundness = 0.25f; t.AngleDegrees = 40f; }),
                Paths.Wave());

            yield return new Figure("l07-spacing", Brush(24, 0.1f, 1f), Brush(24, 1.2f, 1f), Paths.Wave());

            yield return new Figure("l07-interpolation",
                Brush(14, 0.05f, 1f),
                Brush(14, 0.05f, 1f, t => t.SmoothPath = true),
                Paths.Zigzag());

            yield return new Figure("l07-image-tip",
                Brush(34, 1.1f, 1f),
                Brush(34, 1.1f, 1f, t => { t.Kind = TipKind.Image; t.Image = Star; }),
                Paths.Wave());

            TipMask arrow = TipMask.FromFunction(64, (x, y) => (0.8f - x) / 1.6f * 0.8f - MathF.Abs(y) > 0f && x > -0.8f && x < 0.8f ? 1f : 0f);
            yield return new Figure("l07-flip",
                Brush(30, 1.2f, 1f, t => { t.Kind = TipKind.Image; t.Image = arrow; }),
                Brush(30, 1.2f, 1f, t => { t.Kind = TipKind.Image; t.Image = arrow; t.FlipX = true; }),
                Paths.Wave(amplitude: 0f));
        }
    }
}

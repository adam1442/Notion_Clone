using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Preview;

public static class Figures09
{
    private static readonly TipMask Arrow = TipMask.FromFunction(64, (x, y) =>
        (0.8f - x) / 1.6f * 0.8f - MathF.Abs(y) > 0f && x > -0.8f && x < 0.8f ? 1f : 0f);

    private static BrushSettings Brush(float diameter, float spacing, Action<TipShape>? tip = null, Action<ShapeDynamics>? dynamics = null)
    {
        var brush = new BrushSettings { Diameter = diameter, Spacing = spacing, Hardness = 1f, PressureControlsSize = false };
        tip?.Invoke(brush.Get<TipShape>());
        if (dynamics is not null)
        {
            ShapeDynamics sd = brush.Get<ShapeDynamics>();
            sd.Enabled = true;
            dynamics(sd);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l09-angle-jitter",
                Brush(22, 0.9f, t => t.Kind = TipKind.Square),
                Brush(22, 0.9f, t => t.Kind = TipKind.Square, sd => sd.Angle.Jitter = 1f),
                Paths.Wave(), Seed: 4);

            yield return new Figure("l09-angle-direction",
                Brush(36, 0.05f, t => { t.Roundness = 0.2f; t.AngleDegrees = 40f; }),
                Brush(36, 0.05f, t => t.Roundness = 0.2f, sd => sd.Angle.Control = ControlSource.Direction),
                Paths.Wave());

            yield return new Figure("l09-roundness-pressure",
                Brush(40, 0.06f),
                Brush(40, 0.06f, null, sd => { sd.Roundness.Control = ControlSource.Pressure; sd.Roundness.Minimum = 0.15f; }),
                Paths.Wave(), Pressure: t => t);

            yield return new Figure("l09-flip-jitter",
                Brush(30, 1.2f, t => { t.Kind = TipKind.Image; t.Image = Arrow; }),
                Brush(30, 1.2f, t => { t.Kind = TipKind.Image; t.Image = Arrow; }, sd => { sd.FlipXJitter = true; sd.FlipYJitter = true; }),
                Paths.Wave(amplitude: 0f), Seed: 9);
        }
    }
}

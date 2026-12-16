using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Preview;

public static class Figures08
{
    private static BrushSettings Brush(Action<ShapeDynamics>? configure = null)
    {
        var brush = new BrushSettings { Diameter = 34, Spacing = 0.1f, Hardness = 1f, PressureControlsSize = false };
        if (configure is not null)
        {
            ShapeDynamics sd = brush.Get<ShapeDynamics>();
            sd.Enabled = true;
            configure(sd);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l08-size-jitter",
                Brush(),
                Brush(sd => { sd.Size.Jitter = 0.8f; sd.Size.Minimum = 0.1f; }),
                Paths.Wave(), Seed: 3);

            yield return new Figure("l08-fade-minimum",
                Brush(sd => { sd.Size.Control = ControlSource.Fade; sd.Size.FadeSteps = 70; }),
                Brush(sd => { sd.Size.Control = ControlSource.Fade; sd.Size.FadeSteps = 70; sd.Size.Minimum = 0.35f; }),
                Paths.Wave());

            yield return new Figure("l08-pressure-curve",
                Brush(sd => { sd.Size.Control = ControlSource.Pressure; sd.Size.Minimum = 0.1f; }),
                Brush(sd => { sd.Size.Control = ControlSource.Pressure; sd.Size.Minimum = 0.1f; sd.Size.CurvePreset = CurvePreset.EaseIn; }),
                Paths.Wave(), Pressure: t => t);

            yield return new Figure("l08-direction-size",
                Brush(sd => { sd.Size.Control = ControlSource.Pressure; sd.Size.Minimum = 0.1f; }),
                Brush(sd => { sd.Size.Control = ControlSource.Direction; sd.Size.Minimum = 0.1f; }),
                Paths.Wave(), Pressure: t => 1f - 0.7f * MathF.Abs(MathF.Sin(t * MathF.PI * 2f)));
        }
    }
}

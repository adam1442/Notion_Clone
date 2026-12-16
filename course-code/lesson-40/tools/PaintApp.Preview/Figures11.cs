using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Preview;

public static class Figures11
{
    private static readonly Vector4 Foreground = new(0.85f, 0.12f, 0.15f, 1f);
    private static readonly Vector3 Background = new(0.10f, 0.35f, 0.90f);

    private static BrushSettings Brush(Action<ColorDynamics>? configure = null)
    {
        var brush = new BrushSettings { Diameter = 24, Spacing = 0.12f, Hardness = 1f, Color = Foreground, PressureControlsSize = false };
        if (configure is not null)
        {
            ColorDynamics cd = brush.Get<ColorDynamics>();
            cd.Enabled = true;
            cd.Background = Background;
            configure(cd);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l11-fg-bg", Brush(), Brush(cd => cd.ForegroundBackground.Jitter = 1f), Paths.Wave(), Seed: 2);

            yield return new Figure("l11-hue-jitter", Brush(), Brush(cd => cd.HueJitter = 0.3f), Paths.Wave(), Seed: 2);

            yield return new Figure("l11-per-stroke",
                Brush(cd => cd.HueJitter = 0.4f),
                Brush(cd => { cd.HueJitter = 0.4f; cd.PerTip = false; }),
                Paths.Wave(), Seed: 7);

            yield return new Figure("l11-purity",
                Brush(),
                Brush(cd => cd.Purity = -0.8f),
                Paths.Wave());

            yield return new Figure("l11-fg-bg-pressure",
                Brush(),
                Brush(cd => cd.ForegroundBackground.Control = ControlSource.Pressure),
                Paths.Wave(), Pressure: t => t);
        }
    }
}

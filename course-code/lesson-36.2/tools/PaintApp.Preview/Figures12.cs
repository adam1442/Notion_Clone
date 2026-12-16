using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Preview;

public static class Figures12
{
    private static BrushSettings Brush(float spacing, Action<TransferDynamics>? configure = null, float flow = 1f)
    {
        var brush = new BrushSettings { Diameter = 26, Spacing = spacing, Hardness = 1f, Flow = flow, PressureControlsSize = false };
        if (configure is not null)
        {
            TransferDynamics t = brush.Get<TransferDynamics>();
            t.Enabled = true;
            configure(t);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            // Flow jitter is visible only when the dabs do not overlap much.
            yield return new Figure("l12-flow-jitter", Brush(0.6f, flow: 0.9f), Brush(0.6f, t => { t.Flow.Jitter = 1f; t.Flow.Minimum = 0.15f; }, 0.9f), Paths.Wave(), Seed: 4);

            // Same jitter on the flow vs. on the ceiling, with dense dabs: flow washes out, the ceiling does not.
            yield return new Figure("l12-flow-vs-opacity",
                Brush(0.08f, t => { t.Flow.Jitter = 1f; t.Flow.Minimum = 0.2f; }),
                Brush(0.08f, t => { t.Opacity.Jitter = 1f; t.Opacity.Minimum = 0.2f; }),
                Paths.Wave(), Seed: 4);

            yield return new Figure("l12-opacity-pressure",
                Brush(0.1f),
                Brush(0.1f, t => t.Opacity.Control = ControlSource.Pressure),
                Paths.Wave(), Pressure: t => t);
        }
    }
}

using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Preview;

public static class Figures10
{
    private static BrushSettings Brush(Action<Scattering>? configure = null, float diameter = 16f, float spacing = 0.6f)
    {
        var brush = new BrushSettings { Diameter = diameter, Spacing = spacing, Hardness = 1f, PressureControlsSize = false };
        if (configure is not null)
        {
            Scattering s = brush.Get<Scattering>();
            s.Enabled = true;
            configure(s);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l10-scatter", Brush(), Brush(s => s.Scatter = 1.5f), Paths.Wave(amplitude: 20f), Seed: 5);

            yield return new Figure("l10-both-axes",
                Brush(s => s.Scatter = 1.5f),
                Brush(s => { s.Scatter = 1.5f; s.BothAxes = true; }),
                Paths.Wave(amplitude: 20f), Seed: 5);

            yield return new Figure("l10-count",
                Brush(s => s.Scatter = 1f, diameter: 12f, spacing: 1.2f),
                Brush(s => { s.Scatter = 1f; s.Count = 4; s.CountJitter = 0.5f; }, diameter: 12f, spacing: 1.2f),
                Paths.Wave(amplitude: 20f), Seed: 6);

            yield return new Figure("l10-scatter-pressure",
                Brush(s => s.Scatter = 1.5f),
                Brush(s => { s.Scatter = 1.5f; s.Control.Control = ControlSource.Pressure; }),
                Paths.Wave(amplitude: 20f), Seed: 5, Pressure: t => t);
        }
    }
}

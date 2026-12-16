using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dual;
using PaintApp.Core.Brushes.Dynamics;

namespace PaintApp.Preview;

public static class Figures14
{
    private static BrushSettings Brush(Action<DualBrush>? configure = null)
    {
        var brush = new BrushSettings { Diameter = 34, Spacing = 0.12f, Hardness = 1f, PressureControlsSize = false };
        if (configure is not null)
        {
            DualBrush d = brush.Get<DualBrush>();
            d.Enabled = true;
            d.Size = 0.16f;
            d.Hardness = 0.9f;
            configure(d);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l14-dual", Brush(), Brush(d => { d.Spacing = 1.2f; }), Paths.Wave(), Seed: 3);

            yield return new Figure("l14-dual-subtract", Brush(d => d.Spacing = 1.2f), Brush(d => { d.Spacing = 1.2f; d.Mode = DualMode.Subtract; }), Paths.Wave(), Seed: 3);

            yield return new Figure("l14-dual-count",
                Brush(d => { d.Spacing = 2f; d.Count = 1; }),
                Brush(d => { d.Spacing = 2f; d.Count = 4; }),
                Paths.Wave(), Seed: 3);

            yield return new Figure("l14-dual-per-tip",
                Brush(d => { d.Spacing = 1.2f; }),
                Brush(d => { d.Spacing = 1.2f; d.PerTip = true; }),
                Paths.Wave(), Seed: 3);
        }
    }
}

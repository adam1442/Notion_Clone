using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Patterns;

namespace PaintApp.Preview;

public static class Figures13
{
    private static BrushSettings Brush(Action<TextureBrush>? configure = null)
    {
        var brush = new BrushSettings { Diameter = 30, Spacing = 0.12f, Hardness = 1f, Flow = 0.3f, PressureControlsSize = false };
        if (configure is not null)
        {
            TextureBrush t = brush.Get<TextureBrush>();
            t.Enabled = true;
            configure(t);
        }
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l13-texture", Brush(), Brush(t => t.Preset = TexturePreset.Noise), Paths.Wave(), Seed: 3);

            yield return new Figure("l13-scale", Brush(t => t.Scale = 1f), Brush(t => t.Scale = 4f), Paths.Wave(), Seed: 3);

            yield return new Figure("l13-depth-jitter",
                Brush(t => t.Depth = 1f),
                Brush(t => { t.Depth = 1f; t.DepthControl.Jitter = 1f; t.DepthControl.Minimum = 0f; }),
                Paths.Wave(), Seed: 6);

            yield return new Figure("l13-mode-invert",
                Brush(t => t.Preset = TexturePreset.Weave),
                Brush(t => { t.Preset = TexturePreset.Weave; t.Invert = true; t.Mode = TextureMode.Subtract; t.Contrast = 0.4f; }),
                Paths.Wave(), Seed: 3);
        }
    }
}

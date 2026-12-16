using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Presets;

namespace PaintApp.Preview;

/// <summary>Left: a brush built in code. Right: the same brush after Write -> JSON text -> Read. The two panels must look the same.</summary>
public static class Figures16
{
    public static IEnumerable<Figure> All
    {
        get
        {
            var original = new BrushSettings { Diameter = 20, Hardness = 0.7f, Spacing = 0.25f, PressureControlsSize = false };
            original.Get<ShapeDynamics>().Enabled = true;
            original.Get<ShapeDynamics>().Angle.Jitter = 0.8f;
            Scattering scatter = original.Get<Scattering>();
            scatter.Enabled = true; scatter.Scatter = 0.8f; scatter.Count = 2;
            ColorDynamics color = original.Get<ColorDynamics>();
            color.Enabled = true; color.HueJitter = 0.15f;
            NoiseBrush noise = original.Get<NoiseBrush>();
            noise.Enabled = true; noise.Amount = 0.6f;

            BrushSettings loaded = PresetJson.Read(PresetJson.Write(new BrushPreset("demo", "figures", original))).Preset.Brush;
            yield return new Figure("l16-roundtrip", original, loaded, Paths.Wave(), Seed: 3);
        }
    }
}

using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Brushes.Finish;

namespace PaintApp.Preview;

public static class Figures15b
{
    private static BrushSettings Soft(float hardness = 0.4f, float spacing = 0.1f, float diameter = 26f) =>
        new() { Diameter = diameter, Hardness = hardness, Spacing = spacing, PressureControlsSize = false };

    private static BrushSettings With(BrushSettings brush, params IBrushParameter[] groups)
    {
        foreach (IBrushParameter group in groups) brush.Parameters.Set(group);
        return brush;
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l15b-wet-edges", Soft(), With(Soft(), new WetEdges { Enabled = true, Strength = 1f, Radius = 5 }), Paths.Wave(), Seed: 1);
            yield return new Figure("l15b-noise", Soft(0.2f, 0.8f), With(Soft(0.2f, 0.8f), new NoiseBrush { Enabled = true, Amount = 1f }), Paths.Wave(), Seed: 4);

            BrushSettings faint = Soft(0.5f, 0.25f, 22f);
            faint.Flow = 0.12f;
            BrushSettings faintBuild = faint.Clone();
            faintBuild.Parameters.Set(new BuildUp { Enabled = true, Rate = 20f, Delay = 0.1f });
            yield return new Figure("l15b-buildup", faint, faintBuild, [new Vector2(50, 70), new Vector2(150, 40), new Vector2(230, 70)], Seed: 2, HoldSeconds: 1.5f);

            BrushSettings pressured = new() { Diameter = 26, Hardness = 0.9f, Spacing = 0.1f, PressureControlsSize = true, MinSizeFraction = 0.1f };
            yield return new Figure("l15b-pose", pressured, With(pressured.Clone(), new BrushPose { Enabled = true, OverridePressure = true, Pressure = 0.5f }),
                Paths.Wave(), Seed: 1, Pressure: t => 0.1f + 0.9f * MathF.Sin(t * MathF.PI));
        }
    }
}

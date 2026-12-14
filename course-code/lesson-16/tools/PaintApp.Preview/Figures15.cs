using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;

namespace PaintApp.Preview;

public static class Figures15
{
    private static BrushSettings Thin() => new() { Diameter = 7, Spacing = 0.15f, Hardness = 1f, PressureControlsSize = false };

    private static BrushSettings Wide() => new() { Diameter = 14, Spacing = 0.2f, Hardness = 0.8f, PressureControlsSize = false };

    /// <summary>A hand-drawn-like path: a gentle wave plus a deterministic tremor of +-5 px.</summary>
    private static Vector2[] Shaky()
    {
        var points = new List<Vector2>();
        for (float x = 30; x <= 330; x += 3)
        {
            float tremor = 5f * MathF.Sin(x * 0.9f) + 3f * MathF.Sin(x * 2.3f + 1f);
            points.Add(new Vector2(x, 55f + 22f * MathF.Sin((x - 30) / 300f * MathF.Tau) + tremor));
        }
        return [.. points];
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l15-smoothing", Thin(), Thin(), Shaky(), Seed: 1, Assist: new StrokeAssist { SmoothingLength = 30f });
            yield return new Figure("l15-symmetry", Wide(), Wide(), [new(190, 20), new(230, 40), new(250, 70), new(225, 95), new(200, 70)], Seed: 2,
                Assist: new StrokeAssist { Symmetry = SymmetryKind.Vertical, Axis = new Vector2(180, 55) });
            yield return new Figure("l15-radial", Wide(), Wide(), [new(215, 55), new(240, 25), new(270, 55), new(300, 30)], Seed: 2,
                Assist: new StrokeAssist { Symmetry = SymmetryKind.Radial, RadialCount = 6, Axis = new Vector2(180, 55) });
        }
    }
}

using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Preview;

/// <summary>Lesson 43 (CPU reference, not a screenshot of the app): the same hook with Direction and with Initial Direction, and the wheel as a size control.</summary>
public static class Figures43
{
    private static BrushSettings Brush(Action<ShapeDynamics> dynamics)
    {
        var brush = new BrushSettings { Diameter = 30, Spacing = 0.85f, Hardness = 1f, PressureControlsSize = false };
        brush.Get<TipShape>().Roundness = 0.2f;     // a thin ellipse: its angle is easy to see
        ShapeDynamics sd = brush.Get<ShapeDynamics>();
        sd.Enabled = true;
        dynamics(sd);
        return brush;
    }

    /// <summary>Starts going down-right (about 46 degrees), turns up, and ends going up-right.</summary>
    private static Vector2[] Hook()
    {
        var points = new List<Vector2>();
        for (float x = 30; x <= 330; x += 4)
            points.Add(new Vector2(x, 55f + 38f * MathF.Sin((x - 30) / 300f * 1.25f * MathF.Tau)));
        return [.. points];
    }

    public static IEnumerable<Figure> All
    {
        get
        {
            yield return new Figure("l43-initial-direction",
                Brush(sd => sd.Angle.Control = ControlSource.Direction),
                Brush(sd => sd.Angle.Control = ControlSource.InitialDirection),
                Hook(), Seed: 3);

            yield return new Figure("l43-wheel-size",
                Brush(_ => { }),
                Brush(sd => { sd.Size.Control = ControlSource.Wheel; sd.Size.Minimum = 0.15f; }),
                Paths.Wave(), Seed: 3, Wheel: t => 1f - 0.85f * MathF.Sin(t * MathF.PI));
        }
    }
}

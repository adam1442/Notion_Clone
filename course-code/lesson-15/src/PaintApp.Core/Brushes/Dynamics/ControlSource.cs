using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

public enum ControlSource
{
    Off,
    Pressure,
    Tilt,
    PenRotation,
    Direction,
    Fade,
}

public static class ControlSources
{
    /// <summary>Raw control value in [0, 1]. Off returns 1 (full effect, no control).</summary>
    public static float Read(ControlSource source, in DabContext context, int fadeSteps) => source switch
    {
        ControlSource.Pressure => Math.Clamp(context.Point.Pressure, 0f, 1f),
        ControlSource.Tilt => Math.Clamp(context.Point.Tilt, 0f, 1f),
        ControlSource.PenRotation => Wrap01(context.Point.Rotation / MathF.Tau),
        ControlSource.Direction => Wrap01(context.Direction / MathF.Tau),
        ControlSource.Fade => 1f - Math.Clamp(context.Index / (float)Math.Max(1, fadeSteps), 0f, 1f),
        _ => 1f,
    };

    /// <summary>Fractional part in [0, 1), also for negative inputs (-0.25 -> 0.75).</summary>
    public static float Wrap01(float x) => x - MathF.Floor(x);
}

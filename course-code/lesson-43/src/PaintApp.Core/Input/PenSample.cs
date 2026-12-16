using System.Globalization;
using System.Numerics;

namespace PaintApp.Core.Input;

/// <summary>
/// What a pointing device reports at one instant, with no position: the four channels the engine can use.
/// Defaults describe a mouse: full pressure, no tilt, no rotation, wheel "full effect" (see <see cref="StrokePoint.Wheel"/>).
/// </summary>
public readonly record struct PenSample(float Pressure = 1f, float Tilt = 0f, float Rotation = 0f, float Wheel = 1f)
{
    /// <summary>NOT <c>default</c>: a struct's default is all zeros (pressure 0!); the parameter defaults above only apply to <c>new PenSample()</c> with arguments omitted.</summary>
    public static PenSample Mouse => new(1f, 0f, 0f, 1f);

    /// <summary>Pressure, tilt and wheel clamped to 0..1, rotation wrapped to [0, 2π). NaN or infinity falls back to the mouse value of that channel.</summary>
    public PenSample Sanitized() => new(Unit(Pressure, 1f), Unit(Tilt, 0f), Turn(Rotation), Unit(Wheel, 1f));

    public StrokePoint ToPoint(Vector2 position) => new(position, Pressure, Tilt, Rotation, Wheel);

    private static float Unit(float value, float fallback) => float.IsFinite(value) ? Math.Clamp(value, 0f, 1f) : fallback;

    private static float Turn(float radians)
    {
        if (!float.IsFinite(radians)) return 0f;
        float wrapped = radians - MathF.Tau * MathF.Floor(radians / MathF.Tau);
        return wrapped >= MathF.Tau ? 0f : wrapped;   // float rounding can give exactly 2π for tiny negative inputs
    }
}

/// <summary>Text for the status bar: which channels the engine is receiving right now (culture independent).</summary>
public static class PenReadout
{
    public static string Format(PenSample pen, string source)
    {
        PenSample s = pen.Sanitized();
        FormattableString text = $"{source}  P {s.Pressure:0.00}  T {s.Tilt:0.00}  R {s.Rotation * 180f / MathF.PI:0}°  W {s.Wheel:0.00}";
        return text.ToString(CultureInfo.InvariantCulture);
    }
}

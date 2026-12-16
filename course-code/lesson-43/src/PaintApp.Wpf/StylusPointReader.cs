using System.Windows.Input;
using PaintApp.Core.Input;

namespace PaintApp.Wpf;

public static class StylusPointReader
{
    /// <summary>Lesson 43: every channel the engine can use, from one stylus point. A channel the device does not report keeps its mouse value.</summary>
    public static PenSample ReadPen(StylusPoint point, float smoothedPressure)
    {
        (float tilt, float rotation) = ReadTiltAndRotation(point);
        return new PenSample(smoothedPressure, tilt, rotation, ReadWheel(point)).Sanitized();
    }

    /// <summary>Tilt magnitude in 0..1 (0 = perpendicular) and barrel rotation in radians; both 0 if the device does not report them.</summary>
    public static (float Tilt, float Rotation) ReadTiltAndRotation(StylusPoint point)
    {
        float tilt = 0f;
        if (point.HasProperty(StylusPointProperties.XTiltOrientation) && point.HasProperty(StylusPointProperties.YTiltOrientation))
        {
            float x = NormalizeSigned(point, StylusPointProperties.XTiltOrientation);
            float y = NormalizeSigned(point, StylusPointProperties.YTiltOrientation);
            tilt = Math.Clamp(MathF.Sqrt(x * x + y * y), 0f, 1f);
        }

        float rotation = 0f;
        if (point.HasProperty(StylusPointProperties.TwistOrientation))
        {
            StylusPointPropertyInfo info = point.Description.GetPropertyInfo(StylusPointProperties.TwistOrientation);
            float range = info.Maximum - info.Minimum;
            if (range > 0f)
                rotation = (point.GetPropertyValue(StylusPointProperties.TwistOrientation) - info.Minimum) / range * MathF.Tau;
        }
        return (tilt, rotation);
    }

    /// <summary>
    /// The airbrush finger wheel in 0..1, or 1 when the device reports none. UNVERIFIED mapping: Wacom's Wintab FAQ says the airbrush wheel arrives as
    /// "tangent pressure", but Microsoft documents TangentPressure only as "pen tip pressure along the plane of the surface"; whether WPF's
    /// TangentPressure carries the wheel on your driver is exactly what the status-bar tooltip (<see cref="Describe"/>) lets you check. ButtonPressure is the fallback.
    /// </summary>
    public static float ReadWheel(StylusPoint point) =>
        TryRange(point, StylusPointProperties.TangentPressure, out float wheel) ? wheel
        : TryRange(point, StylusPointProperties.ButtonPressure, out wheel) ? wheel
        : 1f;

    /// <summary>Which channels this device's descriptions contain (not whether their values ever change).</summary>
    public static string Describe(StylusPoint point) =>
        $"tilt {Mark(point.HasProperty(StylusPointProperties.XTiltOrientation) && point.HasProperty(StylusPointProperties.YTiltOrientation))}, " +
        $"twist {Mark(point.HasProperty(StylusPointProperties.TwistOrientation))}, " +
        $"tangent pressure (wheel?) {Mark(point.HasProperty(StylusPointProperties.TangentPressure))}, " +
        $"button pressure {Mark(point.HasProperty(StylusPointProperties.ButtonPressure))}";

    private static string Mark(bool present) => present ? "yes" : "no";

    private static bool TryRange(StylusPoint point, StylusPointProperty property, out float value)
    {
        value = 1f;
        if (!point.HasProperty(property)) return false;
        StylusPointPropertyInfo info = point.Description.GetPropertyInfo(property);
        float range = info.Maximum - info.Minimum;
        if (range <= 0f) return false;
        value = Math.Clamp((point.GetPropertyValue(property) - info.Minimum) / range, 0f, 1f);
        return true;
    }

    /// <summary>Value divided by the largest absolute value the device can report, so -1..1.</summary>
    private static float NormalizeSigned(StylusPoint point, StylusPointProperty property)
    {
        StylusPointPropertyInfo info = point.Description.GetPropertyInfo(property);
        int extent = Math.Max(Math.Abs(info.Minimum), Math.Abs(info.Maximum));
        return extent == 0 ? 0f : point.GetPropertyValue(property) / (float)extent;
    }
}

using System.Windows.Input;

namespace PaintApp.Wpf;

public static class StylusPointReader
{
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

    /// <summary>Value divided by the largest absolute value the device can report, so -1..1.</summary>
    private static float NormalizeSigned(StylusPoint point, StylusPointProperty property)
    {
        StylusPointPropertyInfo info = point.Description.GetPropertyInfo(property);
        int extent = Math.Max(Math.Abs(info.Minimum), Math.Abs(info.Maximum));
        return extent == 0 ? 0f : point.GetPropertyValue(property) / (float)extent;
    }
}

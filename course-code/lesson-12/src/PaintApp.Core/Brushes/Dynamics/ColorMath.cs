using System.Numerics;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>RGB/HSV conversion. RGB components and s, v in 0..1; hue in [0, 1) (fraction of the color wheel, 0 = red).</summary>
public static class ColorMath
{
    public static Vector3 RgbToHsv(Vector3 rgb)
    {
        float max = MathF.Max(rgb.X, MathF.Max(rgb.Y, rgb.Z));
        float min = MathF.Min(rgb.X, MathF.Min(rgb.Y, rgb.Z));
        float delta = max - min;

        float h = 0f;
        if (delta > 1e-6f)
        {
            if (max == rgb.X) h = ((rgb.Y - rgb.Z) / delta) % 6f;
            else if (max == rgb.Y) h = (rgb.Z - rgb.X) / delta + 2f;
            else h = (rgb.X - rgb.Y) / delta + 4f;
            h /= 6f;
            if (h < 0f) h += 1f;
        }
        float s = max <= 0f ? 0f : delta / max;
        return new Vector3(h, s, max);
    }

    public static Vector3 HsvToRgb(Vector3 hsv)
    {
        float h = hsv.X - MathF.Floor(hsv.X); // wrap: hue is periodic
        float s = Math.Clamp(hsv.Y, 0f, 1f);
        float v = Math.Clamp(hsv.Z, 0f, 1f);

        float scaled = h * 6f;
        int sector = (int)MathF.Floor(scaled) % 6;
        float f = scaled - MathF.Floor(scaled);
        float p = v * (1f - s);
        float q = v * (1f - s * f);
        float t = v * (1f - s * (1f - f));

        return sector switch
        {
            0 => new Vector3(v, t, p),
            1 => new Vector3(q, v, p),
            2 => new Vector3(p, v, t),
            3 => new Vector3(p, q, v),
            4 => new Vector3(t, p, v),
            _ => new Vector3(v, p, q),
        };
    }
}

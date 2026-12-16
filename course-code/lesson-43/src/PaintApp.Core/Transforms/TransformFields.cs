using System.Globalization;

namespace PaintApp.Core.Transforms;

/// <summary>
/// The text boxes of the options bar (our design): W %, H %, angle °, skew °. Parsing lives here, not in the window, so it is tested.
/// Culture is always invariant ("1.5", not "1,5"): a text box must give the same number on every machine. A trailing % or ° is allowed.
/// </summary>
public static class TransformFields
{
    public const double MinPercent = 0.1;
    public const double MaxPercent = 100_000;
    public const double MaxSkewDegrees = 85;

    public static string Percent(double scale) => (scale * 100).ToString("0.##", CultureInfo.InvariantCulture);

    public static string Degrees(double degrees) => degrees.ToString("0.##", CultureInfo.InvariantCulture);

    public static bool TryNumber(string? text, out double value)
    {
        value = 0;
        if (string.IsNullOrWhiteSpace(text)) return false;
        string t = text.Trim().TrimEnd('%', '°').Trim();
        return double.TryParse(t, NumberStyles.Float, CultureInfo.InvariantCulture, out value) && double.IsFinite(value);
    }

    /// <summary>False (and nothing to apply) when any box is not a number, a scale is under 0.1 % in size, or the skew is not under 85°.</summary>
    public static bool TryParse(string? width, string? height, string? angle, string? skew, out AffineParts parts)
    {
        parts = AffineParts.Identity;
        if (!TryNumber(width, out double w) || !TryNumber(height, out double h) || !TryNumber(angle, out double a) || !TryNumber(skew, out double k)) return false;
        if (Math.Abs(w) < MinPercent || Math.Abs(h) < MinPercent || Math.Abs(w) > MaxPercent || Math.Abs(h) > MaxPercent) return false;
        if (Math.Abs(k) >= MaxSkewDegrees) return false;
        // sx is never negative in AffineParts (a mirror shows up as a negative H), so a negative W is a 180° turn plus a mirror.
        double sx = w / 100, sy = h / 100;
        if (sx < 0) { sx = -sx; sy = -sy; a += 180; }
        parts = new AffineParts(sx, sy, NormalizeDegrees(a), Math.Tan(k * Math.PI / 180.0) * sy);   // shear k = tan(tilt) · sy, see SkewDegrees
        return true;
    }

    /// <summary>
    /// The tilt of the box's vertical edge, in degrees, as the options bar shows it. <see cref="AffineParts.Shear"/> is the sideways offset of
    /// the second axis (linear = R · [[sx, k], [0, sy]]), so the tilt is atan(k / sy) — and the inverse is k = tan(tilt) · sy.
    /// </summary>
    public static double SkewDegrees(AffineParts p) => Math.Atan(p.Shear / p.ScaleY) * 180.0 / Math.PI;

    public static double NormalizeDegrees(double degrees)
    {
        double d = ((degrees + 180.0) % 360.0 + 360.0) % 360.0 - 180.0;
        return d == -180.0 ? 180.0 : d;
    }
}

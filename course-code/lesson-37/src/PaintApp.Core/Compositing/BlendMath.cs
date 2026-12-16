using System.Numerics;

namespace PaintApp.Core.Compositing;

/// <summary>
/// The mixing function B(Cb, Cs) of every <see cref="BlendMode"/>, on STRAIGHT (non-premultiplied) colors in 0..1.
/// Cb = backdrop (what is already there), Cs = source (what we paint). Formulas: W3C Compositing and Blending Level 1, §10.1 and §10.2.
/// This is the CPU reference; the GLSL twin is <c>BlendGlsl</c>.
/// </summary>
public static class BlendMath
{
    public static Vector3 Blend(BlendMode mode, Vector3 cb, Vector3 cs) => mode switch
    {
        BlendMode.Normal => cs,
        BlendMode.Hue => SetLum(SetSat(cs, Sat(cb)), Lum(cb)),
        BlendMode.Saturation => SetLum(SetSat(cb, Sat(cs)), Lum(cb)),
        BlendMode.Color => SetLum(cs, Lum(cb)),
        BlendMode.Luminosity => SetLum(cb, Lum(cs)),
        _ => new Vector3(Channel(mode, cb.X, cs.X), Channel(mode, cb.Y, cs.Y), Channel(mode, cb.Z, cs.Z)),
    };

    /// <summary>The separable modes: one channel at a time. Throws for non-separable modes (they need all three channels).</summary>
    public static float Channel(BlendMode mode, float cb, float cs) => mode switch
    {
        BlendMode.Normal => cs,
        BlendMode.Multiply => cb * cs,
        BlendMode.Screen => Screen(cb, cs),
        BlendMode.Overlay => HardLight(cs, cb),             // overlay = hard-light with the arguments swapped
        BlendMode.Darken => MathF.Min(cb, cs),
        BlendMode.Lighten => MathF.Max(cb, cs),
        BlendMode.ColorDodge => ColorDodge(cb, cs),
        BlendMode.ColorBurn => ColorBurn(cb, cs),
        BlendMode.HardLight => HardLight(cb, cs),
        BlendMode.SoftLight => SoftLight(cb, cs),
        BlendMode.Difference => MathF.Abs(cb - cs),
        BlendMode.Exclusion => cb + cs - 2f * cb * cs,
        _ => throw new ArgumentOutOfRangeException(nameof(mode), mode, "Not a separable blend mode."),
    };

    public static bool IsSeparable(BlendMode mode) => mode is not (BlendMode.Hue or BlendMode.Saturation or BlendMode.Color or BlendMode.Luminosity);

    public static float Screen(float cb, float cs) => cb + cs - cb * cs;

    public static float HardLight(float cb, float cs) => cs <= 0.5f ? cb * (2f * cs) : Screen(cb, 2f * cs - 1f);

    public static float ColorDodge(float cb, float cs) => cb == 0f ? 0f : cs == 1f ? 1f : MathF.Min(1f, cb / (1f - cs));

    public static float ColorBurn(float cb, float cs) => cb == 1f ? 1f : cs == 0f ? 0f : 1f - MathF.Min(1f, (1f - cb) / cs);

    public static float SoftLight(float cb, float cs)
    {
        if (cs <= 0.5f) return cb - (1f - 2f * cs) * cb * (1f - cb);
        float d = cb <= 0.25f ? ((16f * cb - 12f) * cb + 4f) * cb : MathF.Sqrt(cb);
        return cb + (2f * cs - 1f) * (d - cb);
    }

    // ---- helpers of the non-separable modes (W3C §10.2) ----

    public static float Lum(Vector3 c) => 0.3f * c.X + 0.59f * c.Y + 0.11f * c.Z;

    public static float Sat(Vector3 c) => MathF.Max(c.X, MathF.Max(c.Y, c.Z)) - MathF.Min(c.X, MathF.Min(c.Y, c.Z));

    public static Vector3 SetLum(Vector3 c, float l) => ClipColor(c + new Vector3(l - Lum(c)));

    /// <summary>The spec sorts the channels into min / mid / max; scaling (c - min) by s / (max - min) gives the same result without sorting.</summary>
    public static Vector3 SetSat(Vector3 c, float s)
    {
        float max = MathF.Max(c.X, MathF.Max(c.Y, c.Z));
        float min = MathF.Min(c.X, MathF.Min(c.Y, c.Z));
        if (max <= min) return Vector3.Zero;
        return (c - new Vector3(min)) * (s / (max - min));
    }

    public static Vector3 ClipColor(Vector3 c)
    {
        float l = Lum(c);
        float n = MathF.Min(c.X, MathF.Min(c.Y, c.Z));
        float x = MathF.Max(c.X, MathF.Max(c.Y, c.Z));
        var lv = new Vector3(l);
        if (n < 0f && l - n > 1e-12f) c = lv + (c - lv) * (l / (l - n));
        if (x > 1f && x - l > 1e-12f) c = lv + (c - lv) * ((1f - l) / (x - l));
        return c;
    }
}

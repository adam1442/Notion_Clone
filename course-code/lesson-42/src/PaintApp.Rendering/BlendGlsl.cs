using PaintApp.Core.Compositing;

namespace PaintApp.Rendering;

/// <summary>
/// GLSL twin of <see cref="BlendMath"/> + <c>PixelCompositor.Composite</c> (NOT RUN on a GPU yet).
/// Insert it into a fragment shader by replacing <see cref="Marker"/>; then <c>compositePremul(src, dst, mode)</c> is available
/// (both premultiplied; <c>mode</c> = the numeric value of <see cref="BlendMode"/>). The numbers are written from the enum, not typed by hand.
/// Fixed-function blending cannot express these formulas (they need the backdrop color as an INPUT), so a pass that uses them
/// must read the backdrop from a texture copy and write the final pixel with blending disabled.
/// </summary>
public static class BlendGlsl
{
    public const string Marker = "// @BLEND@";

    public static readonly string Source = $$"""
        float bHardLight(float cb, float cs)
        {
            return cs <= 0.5 ? cb * 2.0 * cs : (cb + (2.0 * cs - 1.0) - cb * (2.0 * cs - 1.0));
        }
        float bDodge(float cb, float cs)
        {
            if (cb == 0.0) return 0.0;
            if (cs == 1.0) return 1.0;
            return min(1.0, cb / (1.0 - cs));
        }
        float bBurn(float cb, float cs)
        {
            if (cb == 1.0) return 1.0;
            if (cs == 0.0) return 0.0;
            return 1.0 - min(1.0, (1.0 - cb) / cs);
        }
        float bSoft(float cb, float cs)
        {
            if (cs <= 0.5) return cb - (1.0 - 2.0 * cs) * cb * (1.0 - cb);
            float d = cb <= 0.25 ? ((16.0 * cb - 12.0) * cb + 4.0) * cb : sqrt(cb);
            return cb + (2.0 * cs - 1.0) * (d - cb);
        }
        float bChannel(int mode, float cb, float cs)
        {
            switch (mode)
            {
                case {{(int)BlendMode.Multiply}}: return cb * cs;
                case {{(int)BlendMode.Screen}}: return cb + cs - cb * cs;
                case {{(int)BlendMode.Overlay}}: return bHardLight(cs, cb);
                case {{(int)BlendMode.Darken}}: return min(cb, cs);
                case {{(int)BlendMode.Lighten}}: return max(cb, cs);
                case {{(int)BlendMode.ColorDodge}}: return bDodge(cb, cs);
                case {{(int)BlendMode.ColorBurn}}: return bBurn(cb, cs);
                case {{(int)BlendMode.HardLight}}: return bHardLight(cb, cs);
                case {{(int)BlendMode.SoftLight}}: return bSoft(cb, cs);
                case {{(int)BlendMode.Difference}}: return abs(cb - cs);
                case {{(int)BlendMode.Exclusion}}: return cb + cs - 2.0 * cb * cs;
            }
            return cs;
        }
        float bLum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
        float bSat(vec3 c) { return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
        vec3 bClip(vec3 c)
        {
            float l = bLum(c);
            float n = min(c.r, min(c.g, c.b));
            float x = max(c.r, max(c.g, c.b));
            if (n < 0.0 && l - n > 1e-12) c = vec3(l) + (c - vec3(l)) * (l / (l - n));
            if (x > 1.0 && x - l > 1e-12) c = vec3(l) + (c - vec3(l)) * ((1.0 - l) / (x - l));
            return c;
        }
        vec3 bSetLum(vec3 c, float l) { return bClip(c + vec3(l - bLum(c))); }
        vec3 bSetSat(vec3 c, float s)
        {
            float mx = max(c.r, max(c.g, c.b));
            float mn = min(c.r, min(c.g, c.b));
            if (mx <= mn) return vec3(0.0);
            return (c - vec3(mn)) * (s / (mx - mn));
        }
        vec3 blendRgb(int mode, vec3 cb, vec3 cs)
        {
            if (mode == {{(int)BlendMode.Hue}}) return bSetLum(bSetSat(cs, bSat(cb)), bLum(cb));
            if (mode == {{(int)BlendMode.Saturation}}) return bSetLum(bSetSat(cb, bSat(cs)), bLum(cb));
            if (mode == {{(int)BlendMode.Color}}) return bSetLum(cs, bLum(cb));
            if (mode == {{(int)BlendMode.Luminosity}}) return bSetLum(cb, bLum(cs));
            return vec3(bChannel(mode, cb.r, cs.r), bChannel(mode, cb.g, cs.g), bChannel(mode, cb.b, cs.b));
        }
        // premultiplied in, premultiplied out; same as PixelCompositor.Composite
        vec4 compositePremul(vec4 s, vec4 d, int mode)
        {
            if (mode == {{(int)BlendMode.Normal}}) return s + d * (1.0 - s.a);
            if (s.a <= 0.0) return d;
            if (d.a <= 0.0) return s;
            vec3 cs = clamp(s.rgb / s.a, 0.0, 1.0);
            vec3 cb = clamp(d.rgb / d.a, 0.0, 1.0);
            vec3 mixed = blendRgb(mode, cb, cs);
            vec3 co = s.rgb * (1.0 - d.a) + d.rgb * (1.0 - s.a) + mixed * (s.a * d.a);
            return vec4(co, s.a + d.a * (1.0 - s.a));
        }
        """;
}

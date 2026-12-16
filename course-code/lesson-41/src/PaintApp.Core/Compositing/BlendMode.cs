namespace PaintApp.Core.Compositing;

/// <summary>
/// The 16 blend modes of W3C "Compositing and Blending Level 1" (§10): normal + 11 separable + 4 non-separable.
/// The NUMBERS are part of the contract: the GLSL twin (<c>BlendGlsl</c>) switches on the same values. Files (presets) store the NAME, never the number,
/// so reordering this list cannot corrupt a saved preset. Add new modes at the END (and add the formula to both <c>BlendMath</c> and <c>BlendGlsl</c>).
/// Photoshop has more modes (Dissolve, Linear Burn, Vivid Light, ...): they are not part of this lesson.
/// </summary>
public enum BlendMode
{
    Normal = 0,
    Multiply = 1,
    Screen = 2,
    Overlay = 3,
    Darken = 4,
    Lighten = 5,
    ColorDodge = 6,
    ColorBurn = 7,
    HardLight = 8,
    SoftLight = 9,
    Difference = 10,
    Exclusion = 11,
    Hue = 12,
    Saturation = 13,
    Color = 14,
    Luminosity = 15,
}

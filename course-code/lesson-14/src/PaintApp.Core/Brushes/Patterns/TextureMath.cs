namespace PaintApp.Core.Brushes.Patterns;

public enum TextureMode
{
    /// <summary>alpha' = alpha * (1 - depth * (1 - tone)).</summary>
    Multiply,

    /// <summary>alpha' = max(0, alpha - depth * (1 - tone)).</summary>
    Subtract,
}

/// <summary>Pure formulas of the Texture parameter. The fragment shader in BrushRenderer must stay identical to these.</summary>
public static class TextureMath
{
    /// <summary>Contrast gain: 1 at c = 0, 0 at c = -1 (flat gray), large near +1 (capped at c = 0.99 in the denominator).</summary>
    public static float ContrastGain(float contrast) => (1f + contrast) / (1f - MathF.Min(contrast, 0.99f));

    /// <summary>Raw pattern value 0..1 to the tone used by the mode: invert, then brightness, then contrast around 0.5, then clamp.</summary>
    public static float Tone(float raw, bool invert, float brightness, float contrast)
    {
        float t = invert ? 1f - raw : raw;
        t += brightness;
        t = (t - 0.5f) * ContrastGain(contrast) + 0.5f;
        return Math.Clamp(t, 0f, 1f);
    }

    /// <summary>Applies the tone to a dab's alpha. depth 0 = unchanged, 1 = full effect.</summary>
    public static float Modulate(float alpha, float tone, float depth, TextureMode mode)
    {
        float m = depth * (1f - tone);
        return mode == TextureMode.Subtract ? MathF.Max(0f, alpha - m) : alpha * (1f - m);
    }

    /// <summary>Pattern texel for a canvas pixel. The pattern is anchored to the canvas (it does not move with the brush).</summary>
    public static float Sample(TexturePattern pattern, int x, int y, float scale) =>
        pattern.At((int)MathF.Floor((x + 0.5f) / scale), (int)MathF.Floor((y + 0.5f) / scale));
}

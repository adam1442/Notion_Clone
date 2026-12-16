namespace PaintApp.Core.Compositing;

/// <summary>CPU reference of the alpha formulas the shaders use (premultiplied alpha).</summary>
public static class AlphaMath
{
    /// <summary>"over" for alpha: src + dst * (1 - src).</summary>
    public static float Over(float src, float dst) => src + dst * (1f - src);

    /// <summary>Alpha in the stroke buffer after <paramref name="dabCount"/> overlapping dabs of the given flow.</summary>
    public static float Accumulate(float flow, int dabCount)
    {
        float alpha = 0f;
        for (int i = 0; i < dabCount; i++) alpha = Over(flow, alpha);
        return alpha;
    }

    /// <summary>A dab "owns" a pixel (and sets its opacity ceiling) when its tip coverage there is at least this much. Our design.</summary>
    public const float OwnerCoverage = 0.5f;

    /// <summary>Alpha after the ceiling: min(alpha, cap). A negative cap means "no dab owns this pixel yet" = no ceiling.</summary>
    public static float Capped(float alpha, float cap) => cap < 0f ? alpha : MathF.Min(alpha, cap);

    /// <summary>Factor that scales premultiplied color so its alpha becomes <see cref="Capped"/>. Always in [0, 1].</summary>
    public static float CapScale(float alpha, float cap) => alpha <= 0f || cap < 0f || alpha <= cap ? 1f : cap / alpha;

    /// <summary>Final alpha on the canvas for a stroke: buffer alpha scaled by the stroke opacity (cap).</summary>
    public static float Commit(float bufferAlpha, float opacity) => bufferAlpha * opacity;
}

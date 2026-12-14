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

    /// <summary>Final alpha on the canvas for a stroke: buffer alpha scaled by the stroke opacity (cap).</summary>
    public static float Commit(float bufferAlpha, float opacity) => bufferAlpha * opacity;
}

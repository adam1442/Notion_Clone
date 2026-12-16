namespace PaintApp.Rendering;

/// <summary>
/// GLSL twin of <c>WetEdgesMath</c> (Core). Pasted into the commit shader (StrokePainter) and the preview shader (CanvasRenderer) so both use one text.
/// Not run on a GPU in this course. Cost: (2r+1)^2 texel fetches per pixel that has paint (r &lt;= 8: at most 289); pixels without paint return early.
/// </summary>
internal static class WetEdgesGlsl
{
    public const string Marker = "// @WET_EDGES@";

    public const string Source = """
        float wetAlphaAt(sampler2D buf, sampler2D cap, int useCap, ivec2 p, ivec2 size)
        {
            if (p.x < 0 || p.y < 0 || p.x >= size.x || p.y >= size.y) return 0.0;   // outside the canvas = no paint
            float a = texelFetch(buf, p, 0).a;
            if (useCap == 1)
            {
                vec4 g = texelFetch(cap, p, 0);
                a = min(a, g.g > 0.5 ? g.r : 1.0);   // neighbours are capped too (same as AlphaMath.Capped)
            }
            return a;
        }

        // Same as WetEdgesMath.Scale(WetEdgesMath.Neighborhood(...)).
        float wetScale(sampler2D buf, sampler2D cap, int useCap, vec2 uv, float strength, int radius)
        {
            ivec2 size = textureSize(buf, 0);
            ivec2 p = ivec2(floor(uv * vec2(size)));
            float sum = 0.0;
            for (int dy = -8; dy <= 8; dy++)
            {
                if (dy < -radius || dy > radius) continue;
                for (int dx = -8; dx <= 8; dx++)
                {
                    if (dx < -radius || dx > radius) continue;
                    sum += wetAlphaAt(buf, cap, useCap, p + ivec2(dx, dy), size);
                }
            }
            float side = float(2 * radius + 1);
            float rho = sum / (side * side);
            return 1.0 - strength * 0.65 * smoothstep(0.5, 1.0, rho);
        }
        """;
}

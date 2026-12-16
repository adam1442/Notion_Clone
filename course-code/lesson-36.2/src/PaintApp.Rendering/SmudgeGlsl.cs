namespace PaintApp.Rendering;

/// <summary>
/// GLSL twin of <c>SmudgeMath</c> + the per-pixel body of <c>SmudgeEngine.Apply</c> (NOT RUN on a GPU, not even compiled by a GL driver:
/// the C# build only proves this is a string). One dab = three steps, because a shader must not read the texture it draws into
/// (see the glTextureBarrier page in the lesson's resources):
///   1. copy the dab rectangle of the layer to a backdrop texture (<c>RenderTarget.CopyTo</c>);
///   2. PICKUP pass: draw the whole carry window into carry B, reading carry A and the backdrop;
///   3. DEPOSIT pass: draw the dab rectangle into the layer (blending OFF, scissor = dab rect), reading carry A and the backdrop;
///   then swap A and B. Deposit must read carry A (before this dab's pickup), which is why there are two carry textures.
/// The carry textures must be RGBA16F or RGBA32F: with RGBA8 light smudges round back to the old value (see the lesson).
/// Texture rows: GL row 0 is the BOTTOM, canvas y in <c>TipMath</c> is the TOP, hence the <c>uCanvasSize.y - 1 - y</c> flips.
/// </summary>
public static class SmudgeGlsl
{
    public const string Vertex = """
        #version 330 core
        void main()
        {
            // triangle strip of four vertices covering the viewport; no vertex buffer needed
            vec2 p = vec2((gl_VertexID & 1) != 0 ? 1.0 : -1.0, (gl_VertexID & 2) != 0 ? 1.0 : -1.0);
            gl_Position = vec4(p, 0.0, 1.0);
        }
        """;

    private const string Common = """
        #version 330 core
        uniform sampler2D uBackdrop;   // copy of the layer, premultiplied RGBA
        uniform sampler2D uCarry;      // (2R+1)^2 window, RGBA16F/32F, premultiplied; texel (i, j) = offset (i - R, j - R) from the finger
        uniform ivec2 uCanvasSize;
        uniform ivec2 uCenter;         // integer center of the CURRENT dab, top-left origin
        uniform int uRadius;           // R
        uniform vec4 uDab;             // center.x, center.y, radius, angle (radians, clockwise on screen)
        uniform vec3 uShape;           // roundness, hardness, kind (0 round, 1 square)
        uniform vec2 uFlip;            // +1 or -1 per axis
        uniform float uStrength;       // SmudgeBrush.Strength * dab.Flow
        uniform float uK;              // step factor
        out vec4 oColor;

        float tipCoverage(vec2 pixel)  // same as TipMath.Coverage for Round and Square tips (image tips: not supported here)
        {
            vec2 d = pixel - uDab.xy;
            float c = cos(uDab.w);
            float s = sin(uDab.w);
            vec2 p = vec2((c * d.x + s * d.y) / uDab.z, (-s * d.x + c * d.y) / (uDab.z * uShape.x)) * uFlip;
            float dist = uShape.z > 0.5 ? max(abs(p.x), abs(p.y)) : length(p);
            float pixelWidth = 1.5 / (uDab.z * min(1.0, uShape.x));
            float soft = max(1.0 - uShape.y, pixelWidth);
            float t = clamp((1.0 - dist) / soft, 0.0, 1.0);
            return t * t * (3.0 - 2.0 * t);
        }

        float smudgeDeposit(float coverage, float strength, float k)
        {
            float c = clamp(coverage, 0.0, 1.0) * clamp(strength, 0.0, 1.0);
            if (k <= 0.0 || c <= 0.0) return 0.0;
            return 1.0 - pow(1.0 - c, k);
        }

        float smudgePickup(float coverage, float strength, float k)
        {
            float m = clamp(coverage, 0.0, 1.0);
            if (k <= 0.0 || m <= 0.0) return 0.0;
            return m * (1.0 - pow(clamp(strength, 0.0, 1.0), k));
        }
        """;

    /// <summary>Pass 3: draws into the LAYER (blending off). Pixels outside the carry window are left untouched (discard).</summary>
    public const string DepositFragment = Common + """

        void main()
        {
            ivec2 px = ivec2(int(gl_FragCoord.x), uCanvasSize.y - 1 - int(gl_FragCoord.y));
            ivec2 o = px - uCenter + ivec2(uRadius);
            int side = 2 * uRadius + 1;
            if (o.x < 0 || o.y < 0 || o.x >= side || o.y >= side) discard;

            float a = smudgeDeposit(tipCoverage(vec2(px) + 0.5), uStrength, uK);
            vec4 old = texelFetch(uBackdrop, ivec2(gl_FragCoord.xy), 0);
            oColor = mix(old, texelFetch(uCarry, o, 0), a);
        }
        """;

    /// <summary>Pass 2: draws the whole carry window into carry B (viewport = window size).</summary>
    public const string PickupFragment = Common + """

        void main()
        {
            ivec2 o = ivec2(gl_FragCoord.xy);
            vec4 carried = texelFetch(uCarry, o, 0);
            ivec2 px = uCenter + o - ivec2(uRadius);
            if (px.x < 0 || px.y < 0 || px.x >= uCanvasSize.x || px.y >= uCanvasSize.y)
            {
                oColor = carried;
                return;
            }

            float w = smudgePickup(tipCoverage(vec2(px) + 0.5), uStrength, uK);
            vec4 old = texelFetch(uBackdrop, ivec2(px.x, uCanvasSize.y - 1 - px.y), 0);
            oColor = mix(carried, old, w);
        }
        """;
}

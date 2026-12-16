namespace PaintApp.Rendering;

/// <summary>
/// GLSL twin of <c>PaintApp.Core.Vector.ShapeSdf</c> for rectangles, rounded rectangles and capsules (lines with round caps).
/// NOT compiled by a GL driver and NOT run: it is only a C# string, so this file proves nothing about the shader. The tested reference is the C# class.
/// The quad is drawn slightly larger than the shape (by 1 px) so the anti-aliased edge is not cut off.
/// </summary>
public static class VectorSdfGlsl
{
    public const string Vertex = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;      // (-1..1) quad corner
        uniform vec2 uCenter;                       // shape centre in canvas pixels
        uniform vec2 uHalf;                         // half size in pixels (+1 for the AA margin)
        uniform vec2 uCanvas;                       // canvas size in pixels
        out vec2 vLocal;                            // pixel position relative to the centre
        void main()
        {
            vLocal = aCorner * uHalf;
            vec2 pixel = uCenter + vLocal;
            gl_Position = vec4(pixel / uCanvas * 2.0 - 1.0, 0.0, 1.0);   // y direction depends on the row order of the target (lesson 3)
        }
        """;

    public const string Fragment = """
        #version 330 core
        in vec2 vLocal;
        uniform vec2 uHalfShape;                    // half size of the SHAPE (without the margin)
        uniform float uRadius;                      // corner radius (<= min(uHalfShape))
        uniform vec4 uColor;                        // straight RGBA
        out vec4 outColor;

        float sdRoundedBox(vec2 p, vec2 b, float r)
        {
            vec2 q = abs(p) - b + vec2(r);
            return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        }

        void main()
        {
            float d = sdRoundedBox(vLocal, uHalfShape, uRadius);
            float cov = clamp(0.5 - d, 0.0, 1.0);   // same as ShapeSdf.Coverage
            float a = uColor.a * cov;
            outColor = vec4(uColor.rgb * a, a);     // premultiplied, like every pass in this course
        }
        """;
}

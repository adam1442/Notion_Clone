using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Gpu;
using PaintApp.Core.Transforms;

namespace PaintApp.Rendering;

/// <summary>
/// Draws a layer texture through a <see cref="Mat3"/> into a target (lesson 40): the GPU twin of <c>Resampler</c> (affine) and of <see cref="TransformReference"/> (perspective; lesson 41's <c>ProjectiveResampler</c> uses the same formula).
/// The shader does the interpolation ITSELF with <c>texelFetch</c> instead of letting the hardware filter, for two reasons found in lesson 41's CPU code:
/// a texel outside the source must count as TRANSPARENT (hardware clamp-to-edge would smear the edge pixel), and the weights must follow the same formula as the CPU so the
/// two can be compared. Pixel (i, j) has its center at (i + 0.5, j + 0.5), top-left origin, like everywhere in Core. Blending is off: the pass writes the final color.
/// </summary>
public sealed class GpuTransformRenderer : IDisposable
{
    private const string Fragment = """
        #version 330 core
        uniform sampler2D uSource;      // premultiplied RGBA8, GL row order (bottom row first)
        uniform ivec2 uSourceSize;
        uniform mat3 uBack;             // destination px (top-left, center) -> source px, column-major
        uniform float uDestHeight;
        uniform int uNearest;
        out vec4 FragColor;

        vec4 fetchTexel(ivec2 p)
        {
            if (p.x < 0 || p.y < 0 || p.x >= uSourceSize.x || p.y >= uSourceSize.y) return vec4(0.0);
            return texelFetch(uSource, ivec2(p.x, uSourceSize.y - 1 - p.y), 0);
        }

        void main()
        {
            vec3 s = uBack * vec3(gl_FragCoord.x, uDestHeight - gl_FragCoord.y, 1.0);
            if (!(s.z > 1e-9)) { FragColor = vec4(0.0); return; }           // behind the horizon = Homography.TryApply false
            vec2 uv = s.xy / s.z;
            if (uNearest == 1) { FragColor = fetchTexel(ivec2(floor(uv))); return; }

            vec2 f = uv - 0.5;                                               // same half-pixel shift as Resampler.SampleBilinear
            vec2 f0 = floor(f);
            vec2 t = f - f0;
            ivec2 p = ivec2(f0);
            FragColor = mix(mix(fetchTexel(p), fetchTexel(p + ivec2(1, 0)), t.x),
                            mix(fetchTexel(p + ivec2(0, 1)), fetchTexel(p + ivec2(1, 1)), t.x), t.y);
        }
        """;

    private readonly ShaderProgram _shader = new(FullscreenQuad.VertexSource, Fragment);
    private readonly FullscreenQuad _quad = new();

    public static string FragmentSource => Fragment;

    /// <summary>Fills ALL of <paramref name="destination"/> (pixels the source does not reach become transparent). <paramref name="forward"/> maps source px to destination px.</summary>
    public void Draw(RenderTarget source, RenderTarget destination, Mat3 forward, ResampleMode mode)
    {
        float[] back = GpuTransformMath.InverseMat3(forward);
        destination.Bind();
        GpuBlendState.Off();
        _shader.Use();
        _shader.SetInt("uSource", 0);
        GL.Uniform2(GL.GetUniformLocation(_shader.Handle, "uSourceSize"), source.Width, source.Height);
        GL.UniformMatrix3(GL.GetUniformLocation(_shader.Handle, "uBack"), 1, false, back);
        _shader.SetFloat("uDestHeight", destination.Height);
        _shader.SetInt("uNearest", mode == ResampleMode.Nearest ? 1 : 0);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, source.Texture);
        _quad.Draw();
    }

    public void Dispose()
    {
        _shader.Dispose();
        _quad.Dispose();
    }
}

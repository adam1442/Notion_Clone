using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Gpu;

namespace PaintApp.Rendering;

/// <summary>
/// Draws a canvas texture into the CURRENT framebuffer with zoom and pan (lesson 39). One fragment shader maps each screen pixel to a canvas pixel with
/// <see cref="ViewUniforms"/>: <c>nearest</c> (texelFetch) from zoom 2 up, linear below, transparent outside the canvas, optional checkerboard behind transparent pixels.
/// The texture is premultiplied, so "over the checkerboard" is <c>c + checker · (1 − c.a)</c>. NOT the code path of the WPF canvas (that one is CPU, lesson 33).
/// </summary>
public sealed class GpuViewRenderer : IDisposable
{
    private const string Fragment = """
        #version 330 core
        uniform sampler2D uCanvas;
        uniform ivec2 uCanvasSize;
        uniform float uZoom;
        uniform vec2 uOffset;
        uniform float uViewportHeight;
        uniform int uNearest;
        uniform int uChecker;
        out vec4 FragColor;

        void main()
        {
            vec2 screen = vec2(gl_FragCoord.x, uViewportHeight - gl_FragCoord.y);   // top-left origin, pixel center
            vec2 canvas = (screen - uOffset) / uZoom;                                 // = ViewTransform.ScreenToCanvas
            vec4 c = vec4(0.0);
            if (canvas.x >= 0.0 && canvas.y >= 0.0 && canvas.x < float(uCanvasSize.x) && canvas.y < float(uCanvasSize.y))
            {
                if (uNearest == 1)
                    c = texelFetch(uCanvas, ivec2(floor(canvas.x), uCanvasSize.y - 1 - int(floor(canvas.y))), 0);
                else
                    c = texture(uCanvas, vec2(canvas.x / float(uCanvasSize.x), 1.0 - canvas.y / float(uCanvasSize.y)));
            }

            if (uChecker == 1)
            {
                float check = mod(floor(screen.x / 8.0) + floor(screen.y / 8.0), 2.0) < 1.0 ? 0.80 : 0.62;
                bool inside = canvas.x >= 0.0 && canvas.y >= 0.0 && canvas.x < float(uCanvasSize.x) && canvas.y < float(uCanvasSize.y);
                c = inside ? c + vec4(vec3(check), 1.0) * (1.0 - c.a) : vec4(0.18, 0.18, 0.20, 1.0);
            }

            FragColor = c;
        }
        """;

    private readonly ShaderProgram _shader = new(FullscreenQuad.VertexSource, Fragment);
    private readonly FullscreenQuad _quad = new();

    /// <summary>Source of the fragment shader (public so a test can show it matches the C# formula).</summary>
    public static string FragmentSource => Fragment;

    /// <summary>Draws into the framebuffer that is bound now; the viewport must be set by the caller (it is the pixel size the uniforms were computed for).</summary>
    public void Draw(int canvasTexture, int canvasWidth, int canvasHeight, ViewUniforms view, bool checkerboard = false)
    {
        GpuBlendState.Off();
        _shader.Use();
        _shader.SetInt("uCanvas", 0);
        GL.Uniform2(GL.GetUniformLocation(_shader.Handle, "uCanvasSize"), canvasWidth, canvasHeight);
        _shader.SetFloat("uZoom", view.Zoom);
        _shader.SetVector2("uOffset", new Vector2(view.OffsetX, view.OffsetY));
        _shader.SetFloat("uViewportHeight", view.ViewportHeight);
        _shader.SetInt("uNearest", view.Nearest ? 1 : 0);
        _shader.SetInt("uChecker", checkerboard ? 1 : 0);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, canvasTexture);
        _quad.Draw();
    }

    public void Dispose()
    {
        _shader.Dispose();
        _quad.Dispose();
    }
}

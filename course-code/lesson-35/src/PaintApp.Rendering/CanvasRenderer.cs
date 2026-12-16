using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Compositing;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;

namespace PaintApp.Rendering;

/// <summary>Owns the document texture and draws it (plus an optional stroke preview) to a target framebuffer.</summary>
public sealed class CanvasRenderer : IDisposable
{
    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // 0..1, y downward
        uniform vec4 uRect;                      // x, y, w, h in screen px (top-left origin)
        uniform vec2 uViewport;                  // framebuffer size in px
        out vec2 vUv;
        void main()
        {
            vec2 p = uRect.xy + aCorner * uRect.zw;
            gl_Position = vec4(p.x / uViewport.x * 2.0 - 1.0, 1.0 - p.y / uViewport.y * 2.0, 0.0, 1.0);
            vUv = vec2(aCorner.x, 1.0 - aCorner.y);   // canvas row 0 lives at texture top (v = 1)
        }
        """;

    // The preview must use the same formulas as StrokePainter.Commit, or what you see != what you get.
    private static readonly string FragmentSource = """
        #version 330 core
        in vec2 vUv;
        uniform sampler2D uCanvas;      // premultiplied alpha
        uniform sampler2D uOverlay;     // stroke buffer
        uniform sampler2D uCap;         // opacity ceiling of the stroke (lesson 12)
        uniform int uUseCap;
        uniform int uWetRadius;         // 0 = Wet Edges off (same formula as StrokePainter's commit shader)
        uniform float uWetStrength;
        uniform float uOverlayOpacity;
        uniform int uOverlayMode;       // 0 none, 1 paint, 2 erase
        uniform int uOverlayBlend;      // BlendMode of the stroke being previewed (same shader code as the commit)
        uniform vec3 uPaper;
        out vec4 FragColor;

        // @WET_EDGES@

        // @BLEND@

        vec4 strokeAt(vec2 uv)
        {
            vec4 b = texture(uOverlay, uv);
            if (uUseCap == 1)
            {
                vec4 g = texture(uCap, uv);
                float cap = g.g > 0.5 ? g.r : 1.0;
                if (b.a > cap) b *= cap / b.a;       // must match StrokePainter's commit shader
            }
            if (uWetRadius > 0 && b.a > 0.0) b *= wetScale(uOverlay, uCap, uUseCap, uv, uWetStrength, uWetRadius);
            return b;
        }

        void main()
        {
            vec4 c = texture(uCanvas, vUv);
            if (uOverlayMode == 1)
            {
                vec4 o = strokeAt(vUv) * uOverlayOpacity;
                c = compositePremul(o, c, uOverlayBlend);
            }
            else if (uOverlayMode == 2)
            {
                float a = strokeAt(vUv).a * uOverlayOpacity;
                c = c * (1.0 - a);
            }
            FragColor = vec4(c.rgb + uPaper * (1.0 - c.a), 1.0);
        }
        """.Replace(WetEdgesGlsl.Marker, WetEdgesGlsl.Source).Replace(BlendGlsl.Marker, BlendGlsl.Source);

    private readonly ShaderProgram _shader;
    private readonly int _vao;
    private readonly int _vbo;

    public CanvasSize Size { get; }
    public RenderTarget Canvas { get; }

    public CanvasRenderer(CanvasSize size)
    {
        Size = size;
        _shader = new ShaderProgram(VertexSource, FragmentSource);

        float[] corners = [0f, 0f, 1f, 0f, 0f, 1f, 1f, 1f];
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        GL.BindVertexArray(_vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, corners.Length * sizeof(float), corners, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), 0);

        Canvas = new RenderTarget(size.Width, size.Height);
        Canvas.Clear(0f, 0f, 0f, 0f);
    }

    /// <param name="targetFramebuffer">Use GLWpfControl.Framebuffer, NOT 0.</param>
    public void Draw(int targetFramebuffer, int viewportWidth, int viewportHeight, ViewTransform view, StrokePreview? preview = null)
    {
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, targetFramebuffer);
        GL.Viewport(0, 0, viewportWidth, viewportHeight);
        GL.Disable(EnableCap.Blend);
        GL.Disable(EnableCap.ScissorTest);
        GL.ClearColor(0.125f, 0.125f, 0.14f, 1f);
        GL.Clear(ClearBufferMask.ColorBufferBit);

        _shader.Use();
        _shader.SetVector2("uViewport", new Vector2(viewportWidth, viewportHeight));
        _shader.SetVector4("uRect", new Vector4(view.Offset.X, view.Offset.Y, Size.Width * view.Zoom, Size.Height * view.Zoom));
        _shader.SetVector3("uPaper", new Vector3(1f, 1f, 1f));
        _shader.SetInt("uCanvas", 0);
        _shader.SetInt("uOverlay", 1);
        _shader.SetInt("uCap", 2);
        _shader.SetInt("uUseCap", preview?.CapTexture is > 0 ? 1 : 0);
        _shader.SetInt("uWetRadius", preview?.WetRadius ?? 0);
        _shader.SetFloat("uWetStrength", preview?.WetStrength ?? 0f);

        int mode = preview is null ? 0 : preview.Value.Mode == BrushMode.Erase ? 2 : 1;
        _shader.SetInt("uOverlayMode", mode);
        _shader.SetInt("uOverlayBlend", (int)(preview?.Blend ?? BlendMode.Normal));
        _shader.SetFloat("uOverlayOpacity", preview?.Opacity ?? 0f);

        if (preview?.CapTexture is > 0)
        {
            GL.ActiveTexture(TextureUnit.Texture2);
            GL.BindTexture(TextureTarget.Texture2D, preview.Value.CapTexture);
        }

        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, preview?.Texture ?? Canvas.Texture);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, Canvas.Texture);

        GL.BindVertexArray(_vao);
        GL.DrawArrays(PrimitiveType.TriangleStrip, 0, 4);
    }

    public void Dispose()
    {
        Canvas.Dispose();
        _shader.Dispose();
        GL.DeleteBuffer(_vbo);
        GL.DeleteVertexArray(_vao);
    }
}

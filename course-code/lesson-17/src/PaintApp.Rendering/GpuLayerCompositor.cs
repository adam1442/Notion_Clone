using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Layers;

namespace PaintApp.Rendering;

/// <summary>
/// Draws every visible layer, bottom to top, into one transparent RenderTarget ("the flattened canvas").
/// The shader multiplies the premultiplied pixel by the layer opacity and the fixed-function blend does the "over":
/// glBlendFunc(ONE, ONE_MINUS_SRC_ALPHA) = src + dst*(1-src.a), the same formula as <see cref="LayerCompositor"/>.
/// NOT RUN on a GPU yet; the CPU/GPU equality test is lesson 26.
/// </summary>
public sealed class GpuLayerCompositor : IDisposable
{
    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // 0..1
        out vec2 vUv;
        void main()
        {
            vUv = aCorner;                                   // same orientation as the layer texture: no flip needed
            gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0);
        }
        """;

    private const string FragmentSource = """
        #version 330 core
        in vec2 vUv;
        uniform sampler2D uLayer;       // premultiplied alpha
        uniform float uOpacity;
        out vec4 FragColor;
        void main()
        {
            FragColor = texture(uLayer, vUv) * uOpacity;     // scales color AND alpha
        }
        """;

    private readonly ShaderProgram _shader = new(VertexSource, FragmentSource);
    private readonly int _vao;
    private readonly int _vbo;

    public GpuLayerCompositor()
    {
        float[] corners = [0f, 0f, 1f, 0f, 0f, 1f, 1f, 1f];
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        GL.BindVertexArray(_vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, corners.Length * sizeof(float), corners, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), 0);
    }

    /// <summary>Layers must be <see cref="GpuLayerSurface"/>; anything else is a programming error.</summary>
    public void Flatten(IReadOnlyList<Layer> layers, RenderTarget target)
    {
        target.Bind();
        GL.Viewport(0, 0, target.Width, target.Height);
        GL.Disable(EnableCap.ScissorTest);
        target.Clear(0f, 0f, 0f, 0f);

        GL.Enable(EnableCap.Blend);
        GL.BlendFunc(BlendingFactor.One, BlendingFactor.OneMinusSrcAlpha);

        _shader.Use();
        _shader.SetInt("uLayer", 0);
        GL.BindVertexArray(_vao);
        GL.ActiveTexture(TextureUnit.Texture0);

        foreach (Layer layer in layers)
        {
            if (!layer.Visible || layer.Opacity <= 0f) continue;
            var surface = layer.Surface as GpuLayerSurface ?? throw new NotSupportedException("The GPU compositor needs GpuLayerSurface layers.");
            GL.BindTexture(TextureTarget.Texture2D, surface.Target.Texture);
            _shader.SetFloat("uOpacity", layer.Opacity);
            GL.DrawArrays(PrimitiveType.TriangleStrip, 0, 4);
        }

        GL.Disable(EnableCap.Blend);
    }

    public void Dispose()
    {
        _shader.Dispose();
        GL.DeleteBuffer(_vbo);
        GL.DeleteVertexArray(_vao);
    }
}

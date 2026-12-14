using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;

namespace PaintApp.Rendering;

/// <summary>Draws batches of dabs into a render target with instanced quads.</summary>
public sealed class BrushRenderer : IDisposable
{
    private const int FloatsPerDab = 3; // x, y, diameter

    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // -1..1
        layout(location = 1) in vec3 aDab;      // x, y, diameter in canvas px
        uniform vec2 uCanvas;
        out vec2 vLocal;
        void main()
        {
            vLocal = aCorner;
            vec2 p = aDab.xy + aCorner * (aDab.z * 0.5);
            gl_Position = vec4(p.x / uCanvas.x * 2.0 - 1.0, 1.0 - p.y / uCanvas.y * 2.0, 0.0, 1.0);
        }
        """;

    private const string FragmentSource = """
        #version 330 core
        in vec2 vLocal;
        uniform vec4 uColor;        // straight RGBA
        uniform float uHardness;    // 0..1
        out vec4 FragColor;
        void main()
        {
            float d = length(vLocal);                                   // 0 at center, 1 at rim
            float soft = max(1.0 - uHardness, 1.5 * fwidth(d));         // width of the fade band
            float mask = smoothstep(0.0, 1.0, clamp((1.0 - d) / soft, 0.0, 1.0));
            float a = uColor.a * mask;
            FragColor = vec4(uColor.rgb * a, a);                        // premultiplied
        }
        """;

    private readonly ShaderProgram _shader;
    private readonly int _vao;
    private readonly int _cornerVbo;
    private readonly int _instanceVbo;
    private float[] _scratch = new float[256 * FloatsPerDab];

    /// <summary>Create while the GL context is current.</summary>
    public BrushRenderer()
    {
        _shader = new ShaderProgram(VertexSource, FragmentSource);

        _vao = GL.GenVertexArray();
        GL.BindVertexArray(_vao);

        float[] corners = [-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f];
        _cornerVbo = GL.GenBuffer();
        GL.BindBuffer(BufferTarget.ArrayBuffer, _cornerVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, corners.Length * sizeof(float), corners, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), 0);

        _instanceVbo = GL.GenBuffer();
        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, FloatsPerDab, VertexAttribPointerType.Float, false, FloatsPerDab * sizeof(float), 0);
        GL.VertexAttribDivisor(1, 1); // advance once per instance
    }

    public void Draw(RenderTarget target, DabBatch batch)
    {
        int count = batch.Dabs.Count;
        if (count == 0) return;

        if (_scratch.Length < count * FloatsPerDab)
            _scratch = new float[count * FloatsPerDab * 2];

        for (int i = 0; i < count; i++)
        {
            Dab dab = batch.Dabs[i];
            _scratch[i * FloatsPerDab + 0] = dab.Position.X;
            _scratch[i * FloatsPerDab + 1] = dab.Position.Y;
            _scratch[i * FloatsPerDab + 2] = dab.Diameter;
        }

        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, count * FloatsPerDab * sizeof(float), _scratch, BufferUsageHint.StreamDraw);

        target.Bind();
        GL.Enable(EnableCap.Blend);
        if (batch.Brush.Mode == BrushMode.Paint)
            GL.BlendFunc(BlendingFactor.One, BlendingFactor.OneMinusSrcAlpha);   // out = src + dst*(1-src.a)
        else
            GL.BlendFunc(BlendingFactor.Zero, BlendingFactor.OneMinusSrcAlpha);  // out = dst*(1-src.a)

        _shader.Use();
        _shader.SetVector2("uCanvas", new Vector2(target.Width, target.Height));
        _shader.SetVector4("uColor", batch.Brush.Color);
        _shader.SetFloat("uHardness", batch.Brush.Hardness);

        GL.BindVertexArray(_vao);
        GL.DrawArraysInstanced(PrimitiveType.TriangleStrip, 0, 4, count);
        GL.Disable(EnableCap.Blend);
    }

    public void Dispose()
    {
        _shader.Dispose();
        GL.DeleteBuffer(_cornerVbo);
        GL.DeleteBuffer(_instanceVbo);
        GL.DeleteVertexArray(_vao);
    }
}

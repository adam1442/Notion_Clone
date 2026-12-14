using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;

namespace PaintApp.Rendering;

/// <summary>Draws batches of dabs into a stroke buffer with instanced quads.</summary>
public sealed class BrushRenderer : IDisposable
{
    private const int FloatsPerDab = 4; // x, y, diameter, flow

    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // -1..1
        layout(location = 1) in vec4 aDab;      // x, y, diameter (canvas px), flow
        uniform vec2 uCanvas;
        out vec2 vLocal;
        out float vFlow;
        void main()
        {
            vLocal = aCorner;
            vFlow = aDab.w;
            vec2 p = aDab.xy + aCorner * (aDab.z * 0.5);
            gl_Position = vec4(p.x / uCanvas.x * 2.0 - 1.0, 1.0 - p.y / uCanvas.y * 2.0, 0.0, 1.0);
        }
        """;

    private const string FragmentSource = """
        #version 330 core
        in vec2 vLocal;
        in float vFlow;
        uniform vec4 uColor;        // straight RGBA
        uniform float uHardness;    // 0..1
        out vec4 FragColor;
        void main()
        {
            float d = length(vLocal);
            float soft = max(1.0 - uHardness, 1.5 * fwidth(d));
            float mask = smoothstep(0.0, 1.0, clamp((1.0 - d) / soft, 0.0, 1.0));
            float a = uColor.a * mask * vFlow;
            FragColor = vec4(uColor.rgb * a, a);        // premultiplied
        }
        """;

    private readonly ShaderProgram _shader;
    private readonly int _vao;
    private readonly int _cornerVbo;
    private readonly int _instanceVbo;
    private float[] _scratch = new float[256 * FloatsPerDab];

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
        GL.VertexAttribDivisor(1, 1);
    }

    /// <summary>Accumulates the batch in <paramref name="strokeBuffer"/> (always "normal" blending).</summary>
    public void Draw(RenderTarget strokeBuffer, DabBatch batch)
    {
        int count = batch.Dabs.Count;
        if (count == 0) return;

        if (_scratch.Length < count * FloatsPerDab)
            _scratch = new float[count * FloatsPerDab * 2];

        for (int i = 0; i < count; i++)
        {
            Dab dab = batch.Dabs[i];
            int o = i * FloatsPerDab;
            _scratch[o + 0] = dab.Position.X;
            _scratch[o + 1] = dab.Position.Y;
            _scratch[o + 2] = dab.Diameter;
            _scratch[o + 3] = dab.Flow;
        }

        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, count * FloatsPerDab * sizeof(float), _scratch, BufferUsageHint.StreamDraw);

        strokeBuffer.Bind();
        GL.Enable(EnableCap.Blend);
        GL.BlendFunc(BlendingFactor.One, BlendingFactor.OneMinusSrcAlpha);

        _shader.Use();
        _shader.SetVector2("uCanvas", new Vector2(strokeBuffer.Width, strokeBuffer.Height));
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

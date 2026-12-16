using OpenTK.Graphics.OpenGL4;

namespace PaintApp.Rendering;

/// <summary>One quad that covers the whole render target; every "image processing" pass (blur, blit, resample) draws it with its own fragment shader (lesson 38).</summary>
public sealed class FullscreenQuad : IDisposable
{
    /// <summary>vUv runs 0..1 with the bottom-left origin of GL; most passes use <c>gl_FragCoord</c> and <c>texelFetch</c> instead and ignore it.</summary>
    public const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;
        out vec2 vUv;
        void main()
        {
            vUv = aCorner;
            gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0);
        }
        """;

    private readonly int _vao;
    private readonly int _vbo;

    public FullscreenQuad()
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

    public void Draw()
    {
        GL.BindVertexArray(_vao);
        GL.DrawArrays(PrimitiveType.TriangleStrip, 0, 4);
    }

    public void Dispose()
    {
        GL.DeleteBuffer(_vbo);
        GL.DeleteVertexArray(_vao);
    }
}

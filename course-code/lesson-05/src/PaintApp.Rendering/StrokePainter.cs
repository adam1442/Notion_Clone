using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;
using PaintApp.Core.Geometry;

namespace PaintApp.Rendering;

/// <summary>What the display pass needs to show an in-progress stroke without touching the canvas.</summary>
public readonly record struct StrokePreview(int Texture, float Opacity, BrushMode Mode);

/// <summary>Owns the stroke buffer: accumulates dabs, previews them, and commits them to the canvas.</summary>
public sealed class StrokePainter : IDisposable
{
    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // -1..1
        out vec2 vUv;
        void main()
        {
            vUv = aCorner * 0.5 + 0.5;          // same orientation as the canvas: no flip
            gl_Position = vec4(aCorner, 0.0, 1.0);
        }
        """;

    private const string FragmentSource = """
        #version 330 core
        in vec2 vUv;
        uniform sampler2D uBuffer;   // premultiplied
        uniform float uOpacity;
        out vec4 FragColor;
        void main()
        {
            FragColor = texture(uBuffer, vUv) * uOpacity;
        }
        """;

    private readonly BrushRenderer _dabs = new();
    private readonly RenderTarget _buffer;
    private readonly ShaderProgram _composite;
    private readonly int _vao;
    private readonly int _vbo;

    public StrokePainter(int width, int height)
    {
        _buffer = new RenderTarget(width, height);
        _buffer.Clear(0f, 0f, 0f, 0f);
        _composite = new ShaderProgram(VertexSource, FragmentSource);

        float[] corners = [-1f, -1f, 1f, -1f, -1f, 1f, 1f, 1f];
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        GL.BindVertexArray(_vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, corners.Length * sizeof(float), corners, BufferUsageHint.StaticDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 2, VertexAttribPointerType.Float, false, 2 * sizeof(float), 0);
    }

    public void DrawDabs(DabBatch batch) => _dabs.Draw(_buffer, batch);

    public StrokePreview PreviewFor(BrushSettings brush) => new(_buffer.Texture, brush.Opacity, brush.Mode);

    /// <summary>Writes buffer x opacity into the canvas inside <paramref name="dirty"/>, then clears that part of the buffer.</summary>
    public void Commit(RenderTarget canvas, BrushSettings brush, PixelRect dirty)
    {
        PixelRect rect = dirty.Intersect(new PixelRect(0, 0, canvas.Width, canvas.Height));
        if (rect.IsEmpty) return;

        int glY = canvas.Height - (rect.Y + rect.Height); // scissor uses a bottom-left origin

        GL.Enable(EnableCap.ScissorTest);
        GL.Scissor(rect.X, glY, rect.Width, rect.Height);

        canvas.Bind();
        GL.Enable(EnableCap.Blend);
        if (brush.Mode == BrushMode.Paint)
            GL.BlendFunc(BlendingFactor.One, BlendingFactor.OneMinusSrcAlpha);
        else
            GL.BlendFunc(BlendingFactor.Zero, BlendingFactor.OneMinusSrcAlpha);

        _composite.Use();
        _composite.SetFloat("uOpacity", brush.Opacity);
        _composite.SetInt("uBuffer", 0);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _buffer.Texture);
        GL.BindVertexArray(_vao);
        GL.DrawArrays(PrimitiveType.TriangleStrip, 0, 4);
        GL.Disable(EnableCap.Blend);

        _buffer.Clear(0f, 0f, 0f, 0f); // the scissor box limits the clear to the dirty rect
        GL.Disable(EnableCap.ScissorTest);
    }

    public void Dispose()
    {
        _dabs.Dispose();
        _buffer.Dispose();
        _composite.Dispose();
        GL.DeleteBuffer(_vbo);
        GL.DeleteVertexArray(_vao);
    }
}

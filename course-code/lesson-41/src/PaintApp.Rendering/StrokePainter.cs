using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;
using PaintApp.Core.Compositing;
using PaintApp.Core.Brushes.Finish;
using PaintApp.Core.Geometry;

namespace PaintApp.Rendering;

/// <summary>What the display pass needs to show an in-progress stroke without touching the canvas.</summary>
public readonly record struct StrokePreview(int Texture, float Opacity, BrushMode Mode, int CapTexture = 0, int WetRadius = 0, float WetStrength = 0f, BlendMode Blend = BlendMode.Normal);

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

    private static readonly string FragmentSource = """
        #version 330 core
        in vec2 vUv;
        uniform sampler2D uBuffer;   // premultiplied
        uniform sampler2D uCap;      // r = opacity ceiling, g = 1 where some dab owns the pixel
        uniform int uUseCap;
        uniform float uOpacity;
        uniform int uWetRadius;      // 0 = Wet Edges off
        uniform float uWetStrength;
        uniform sampler2D uBackdrop; // copy of the canvas (only read when uBlend != 0)
        uniform int uBlend;          // BlendMode value; 0 = Normal = fixed-function blending does the work
        out vec4 FragColor;

        // @WET_EDGES@

        // @BLEND@
        void main()
        {
            vec4 b = texture(uBuffer, vUv);
            if (uUseCap == 1)
            {
                vec4 g = texture(uCap, vUv);
                float cap = g.g > 0.5 ? g.r : 1.0;
                if (b.a > cap) b *= cap / b.a;       // same as AlphaMath.CapScale
            }
            if (uWetRadius > 0 && b.a > 0.0) b *= wetScale(uBuffer, uCap, uUseCap, vUv, uWetStrength, uWetRadius);
            vec4 s = b * uOpacity;
            FragColor = uBlend == 0 ? s : compositePremul(s, texture(uBackdrop, vUv), uBlend);
        }
        """.Replace(WetEdgesGlsl.Marker, WetEdgesGlsl.Source).Replace(BlendGlsl.Marker, BlendGlsl.Source);

    private readonly BrushRenderer _dabs = new();
    private readonly RenderTarget _buffer;
    private readonly RenderTarget _cap;
    private RenderTarget? _backdrop;   // created the first time a non-Normal blend mode is committed
    private bool _capUsed;
    private readonly ShaderProgram _composite;
    private readonly int _vao;
    private readonly int _vbo;

    public StrokePainter(int width, int height)
    {
        _buffer = new RenderTarget(width, height);
        _buffer.Clear(0f, 0f, 0f, 0f);
        _cap = new RenderTarget(width, height);
        _cap.Clear(0f, 0f, 0f, 0f);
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

    public void DrawDabs(DabBatch batch)
    {
        // Once any dab of the stroke has a ceiling < 1, every later dab must write to the cap target too (it may overwrite an older ceiling).
        if (!_capUsed)
        {
            foreach (Dab dab in batch.Dabs)
            {
                if (dab.Opacity < 1f) { _capUsed = true; break; }
            }
        }

        _dabs.Draw(_buffer, batch, _capUsed ? _cap : null);
    }

    public StrokePreview PreviewFor(BrushSettings brush)
    {
        (int radius, float strength) = WetOf(brush);
        return new(_buffer.Texture, brush.Opacity, brush.Mode, _capUsed ? _cap.Texture : 0, radius, strength,
            brush.Mode == BrushMode.Paint ? StrokeBlend.ModeOf(brush) : BlendMode.Normal);
    }

    private static (int Radius, float Strength) WetOf(BrushSettings brush) =>
        brush.Parameters.TryGet<WetEdges>() is { Enabled: true, Strength: > 0f } wet ? (wet.Radius, wet.Strength) : (0, 0f);

    /// <summary>Writes buffer x opacity into the canvas inside <paramref name="dirty"/>, then clears that part of the buffer.</summary>
    public void Commit(RenderTarget canvas, BrushSettings brush, PixelRect dirty)
    {
        PixelRect rect = dirty.Intersect(new PixelRect(0, 0, canvas.Width, canvas.Height));
        if (rect.IsEmpty) return;

        int glY = canvas.Height - (rect.Y + rect.Height); // scissor uses a bottom-left origin

        GL.Enable(EnableCap.ScissorTest);
        GL.Scissor(rect.X, glY, rect.Width, rect.Height);

        // Normal / Erase: fixed-function blending. Any other blend mode needs the backdrop color inside the shader: copy it, then write without blending.
        BlendMode blend = brush.Mode == BrushMode.Paint ? StrokeBlend.ModeOf(brush) : BlendMode.Normal;
        if (blend != BlendMode.Normal)
        {
            _backdrop ??= new RenderTarget(canvas.Width, canvas.Height);
            canvas.CopyTo(_backdrop, rect);
        }

        canvas.Bind();
        if (blend == BlendMode.Normal) GpuBlendState.Apply(brush.Mode);
        else GpuBlendState.Off();

        _composite.Use();
        _composite.SetFloat("uOpacity", brush.Opacity);
        (int wetRadius, float wetStrength) = WetOf(brush);
        _composite.SetInt("uWetRadius", wetRadius);
        _composite.SetFloat("uWetStrength", wetStrength);
        _composite.SetInt("uBuffer", 0);
        _composite.SetInt("uCap", 1);
        _composite.SetInt("uBackdrop", 2);
        _composite.SetInt("uBlend", (int)blend);
        _composite.SetInt("uUseCap", _capUsed ? 1 : 0);
        GL.ActiveTexture(TextureUnit.Texture2);
        GL.BindTexture(TextureTarget.Texture2D, _backdrop?.Texture ?? 0);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, _cap.Texture);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _buffer.Texture);
        GL.BindVertexArray(_vao);
        GL.DrawArrays(PrimitiveType.TriangleStrip, 0, 4);
        GpuBlendState.Off();

        _buffer.Clear(0f, 0f, 0f, 0f); // the scissor box limits the clear to the dirty rect
        if (_capUsed) _cap.Clear(0f, 0f, 0f, 0f);
        _capUsed = false;
        GL.Disable(EnableCap.ScissorTest);
    }

    public void Dispose()
    {
        _dabs.Dispose();
        _buffer.Dispose();
        _cap.Dispose();
        _backdrop?.Dispose();
        _composite.Dispose();
        GL.DeleteBuffer(_vbo);
        GL.DeleteVertexArray(_vao);
    }
}

using System.Numerics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Dual;
using PaintApp.Core.Brushes.Dynamics;
using PaintApp.Core.Gpu;
using PaintApp.Core.Brushes.Patterns;
using PaintApp.Core.Brushes.Tip;

namespace PaintApp.Rendering;

/// <summary>Draws batches of dabs into a stroke buffer with instanced quads (analytic round/square tips, textured image tips, per-dab color).</summary>
public sealed class BrushRenderer : IDisposable
{
    private const int FloatsPerDab = 16; // x, y, diameter, flow | angle, roundness, flipX, flipY | r, g, b, opacity | textureDepth, dualSeed, noiseSeed, 0

    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // -1..1
        layout(location = 1) in vec4 aDab;      // x, y, diameter (canvas px), flow
        layout(location = 2) in vec4 aShape;    // angle (rad, clockwise on screen), roundness, flipX, flipY
        layout(location = 3) in vec4 aColor;    // straight rgb of this dab, opacity ceiling
        layout(location = 4) in vec4 aExtra;    // texture depth, dual seed (negative = none)
        uniform vec2 uCanvas;
        uniform int uCopies;                 // lesson 40: symmetric copies per dab (1 = none); instance i draws copy (i % uCopies) of dab (i / uCopies)
        uniform vec4 uCopyLinear[64];        // m00 m01 m10 m11
        uniform vec4 uCopyPose[64];          // centerX centerY angleSign angleOffset
        uniform vec2 uCopyFlip[64];          // toggle flipX, toggle flipY (0 or 1)
        out vec2 vLocal;
        out float vFlow;
        out vec3 vColor;
        out float vOpacity;
        out float vDepth;
        out float vDualSeed;
        out float vNoiseSeed;
        out float vRadius;
        out vec2 vCanvas;
        void main()
        {
            int copy = gl_InstanceID % uCopies;
            vec4 lin = uCopyLinear[copy];
            vec4 pose = uCopyPose[copy];
            vec2 rel = aDab.xy - pose.xy;
            vec2 dabPos = pose.xy + vec2(lin.x * rel.x + lin.y * rel.y, lin.z * rel.x + lin.w * rel.y);   // = SymmetryCopy.Apply (C#)
            float dabAngle = pose.z * aShape.x + pose.w;
            float flipXv = abs(aShape.z - uCopyFlip[copy].x);                                           // xor of two 0/1 values
            float flipYv = abs(aShape.w - uCopyFlip[copy].y);
            vec2 flip = vec2(flipXv > 0.5 ? -1.0 : 1.0, flipYv > 0.5 ? -1.0 : 1.0);
            vLocal = aCorner * flip;
            vFlow = aDab.w;
            vColor = aColor.rgb;
            vOpacity = aColor.w;
            vDepth = aExtra.x;
            vDualSeed = aExtra.y;
            vNoiseSeed = aExtra.z;
            vRadius = aDab.z * 0.5;

            float r = aDab.z * 0.5;
            vec2 local = aCorner * vec2(r, r * aShape.y);
            float c = cos(dabAngle);
            float s = sin(dabAngle);
            vec2 p = dabPos + vec2(c * local.x - s * local.y, s * local.x + c * local.y);
            vCanvas = p;                            // canvas pixels, y down
            gl_Position = vec4(p.x / uCanvas.x * 2.0 - 1.0, 1.0 - p.y / uCanvas.y * 2.0, 0.0, 1.0);
        }
        """;

    private const string FragmentSource = """
        #version 330 core
        in vec2 vLocal;
        in float vFlow;
        in vec3 vColor;
        in float vOpacity;
        in float vDepth;
        in float vDualSeed;
        in float vNoiseSeed;
        in float vRadius;
        in vec2 vCanvas;
        uniform int uPass;          // 0 = color into the stroke buffer, 1 = opacity ceiling into the cap target
        uniform vec4 uColor;        // only .a (brush alpha) is used; the color comes from the dab
        uniform float uHardness;    // 0..1
        uniform int uKind;          // 0 round, 1 square, 2 image
        uniform sampler2D uTip;     // R8 alpha, row 0 = top
        uniform int uTexOn;         // 1 = Texture parameter enabled
        uniform sampler2D uPattern; // R8, repeat, nearest; row 0 = canvas row 0
        uniform vec2 uPatternSize;  // pattern width, height in texels
        uniform vec4 uTexParams;    // scale, brightness, contrast, invert
        uniform int uTexMode;       // 0 multiply, 1 subtract
        uniform int uDualOn;        // 1 = Dual Brush enabled
        uniform vec4 uDual;         // size, cell, scatter, hardness
        uniform float uNoise;       // Noise amount (0 = off); same formula as NoiseMath (C#)
        uniform ivec3 uDualMode;    // count, mode (0 multiply, 1 subtract), perTip
        out vec4 FragColor;

        float edge(float dist)
        {
            float soft = max(1.0 - uHardness, 1.5 * fwidth(dist));
            return smoothstep(0.0, 1.0, clamp((1.0 - dist) / soft, 0.0, 1.0));
        }

        // Same formulas as TextureMath.Tone / Modulate (C#). Change both together.
        float textured(float a, float depth)
        {
            float t = texture(uPattern, vCanvas / (uPatternSize * uTexParams.x)).r;
            if (uTexParams.w > 0.5) t = 1.0 - t;
            t += uTexParams.y;
            t = (t - 0.5) * ((1.0 + uTexParams.z) / (1.0 - min(uTexParams.z, 0.99))) + 0.5;
            t = clamp(t, 0.0, 1.0);
            float m = depth * (1.0 - t);
            return uTexMode == 1 ? max(a - m, 0.0) : a * (1.0 - m);
        }

        // Same code as DualMath.Hash / Mask (C#). Change both together.
        uint dualMix(uint h)
        {
            h ^= h >> 16;
            h *= 0x7feb352du;
            h ^= h >> 15;
            h *= 0x846ca68bu;
            h ^= h >> 16;
            return h;
        }

        float dualHash(uint seed, int cx, int cy, int k, uint salt)
        {
            uint h = dualMix(seed * 2654435761u + salt * 0x9E3779B9u);
            h = dualMix(h ^ uint(cx));
            h = dualMix(h + uint(cy));
            h = dualMix(h ^ (uint(k) * 0x27d4eb2fu));
            return float(h & 0xFFFFFFu) / 16777216.0;
        }

        float dualMask(vec2 p, uint seed)
        {
            float g = uDual.y;
            ivec2 c0 = ivec2(floor(p / g));
            float best = 0.0;
            for (int dy = -1; dy <= 1; dy++)
            for (int dx = -1; dx <= 1; dx++)
            {
                for (int k = 0; k < uDualMode.x; k++)
                {
                    float scatter = k == 0 ? uDual.z : 1.0;
                    int cx = c0.x + dx, cy = c0.y + dy;
                    vec2 o = (vec2(dualHash(seed, cx, cy, k, 1u), dualHash(seed, cx, cy, k, 2u)) - 0.5) * scatter;
                    vec2 center = (vec2(cx, cy) + 0.5 + o) * g;
                    float dist = length(p - center) / uDual.x;
                    float soft = max(1.0 - uDual.w, 0.05);
                    float t = clamp((1.0 - dist) / soft, 0.0, 1.0);
                    best = max(best, t * t * (3.0 - 2.0 * t));
                }
            }
            return best;
        }

        void main()
        {
            float mask;
            if (uKind == 0)      mask = edge(length(vLocal));
            else if (uKind == 1) mask = edge(max(abs(vLocal.x), abs(vLocal.y)));
            else                 mask = texture(uTip, vLocal * 0.5 + 0.5).r;

            if (uPass == 1)
            {
                // Ownership: only where this dab covers at least half. r = ceiling, g = owned flag. No blending: last dab wins.
                if (mask < 0.5 || vFlow <= 0.0) discard;
                FragColor = vec4(vOpacity, 1.0, 0.0, 1.0);
                return;
            }

            float a = uColor.a * mask * vFlow;
            if (uTexOn == 1 && vDepth > 0.0) a = textured(a, vDepth);
            if (uDualOn == 1 && vDualSeed >= 0.0)
            {
                vec2 p = uDualMode.z == 1 ? vLocal : vCanvas / vRadius;
                float m = dualMask(p, uint(vDualSeed * 16777216.0));
                a *= uDualMode.y == 1 ? 1.0 - m : m;
            }
            if (uNoise > 0.0 && vNoiseSeed >= 0.0)
            {
                ivec2 q = ivec2(floor(vCanvas));
                float u = dualHash(uint(vNoiseSeed * 16777216.0), q.x, q.y, 0, 0x4E4F4953u);
                a = clamp(a + uNoise * (2.0 * u - 1.0) * 4.0 * a * (1.0 - a), 0.0, 1.0);
            }
            FragColor = vec4(vColor * a, a);        // premultiplied
        }
        """;

    private readonly ShaderProgram _shader;
    private readonly int _vao;
    private readonly int _cornerVbo;
    private readonly int _instanceVbo;
    private readonly Dictionary<TipMask, int> _tipTextures = [];
    private readonly Dictionary<TexturePattern, int> _patternTextures = [];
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

        int stride = FloatsPerDab * sizeof(float);
        _instanceVbo = GL.GenBuffer();
        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        for (int attribute = 1; attribute <= 4; attribute++)
        {
            GL.EnableVertexAttribArray(attribute);
            GL.VertexAttribPointer(attribute, 4, VertexAttribPointerType.Float, false, stride, (attribute - 1) * 4 * sizeof(float));
            GL.VertexAttribDivisor(attribute, 1);
        }
    }

    /// <summary>
    /// Accumulates the batch in <paramref name="strokeBuffer"/> (always "normal" blending). If <paramref name="capTarget"/> is given,
    /// a second pass writes each dab's opacity ceiling there (no blending, so the last dab wins).
    /// Lesson 40: with <paramref name="copies"/> (from <see cref="SymmetryCopies.Build"/>) every dab is drawn once per copy by instancing; the vertex shader makes the copies,
    /// in dab-major order like <c>SymmetryMath.Expand</c>. The batch then holds the ORIGINAL dabs only.
    /// </summary>
    public void Draw(RenderTarget strokeBuffer, DabBatch batch, RenderTarget? capTarget = null, IReadOnlyList<SymmetryCopy>? copies = null)
    {
        int count = batch.Dabs.Count;
        if (count == 0) return;

        if (_scratch.Length < count * FloatsPerDab)
            _scratch = new float[count * FloatsPerDab * 2];

        var fallback = new Vector3(batch.Brush.Color.X, batch.Brush.Color.Y, batch.Brush.Color.Z);
        for (int i = 0; i < count; i++)
        {
            Dab dab = batch.Dabs[i];
            Vector3 color = dab.Color ?? fallback;
            int o = i * FloatsPerDab;
            _scratch[o + 0] = dab.Position.X;
            _scratch[o + 1] = dab.Position.Y;
            _scratch[o + 2] = dab.Diameter;
            _scratch[o + 3] = dab.Flow;
            _scratch[o + 4] = dab.Angle;
            _scratch[o + 5] = dab.Roundness;
            _scratch[o + 6] = dab.FlipX ? 1f : 0f;
            _scratch[o + 7] = dab.FlipY ? 1f : 0f;
            _scratch[o + 8] = color.X;
            _scratch[o + 9] = color.Y;
            _scratch[o + 10] = color.Z;
            _scratch[o + 11] = dab.Opacity;
            _scratch[o + 12] = dab.TextureDepth;
            _scratch[o + 13] = dab.DualSeed;
            _scratch[o + 14] = dab.NoiseSeed;
            _scratch[o + 15] = 0f;
        }

        GL.BindBuffer(BufferTarget.ArrayBuffer, _instanceVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, count * FloatsPerDab * sizeof(float), _scratch, BufferUsageHint.StreamDraw);

        TipShape? tip = batch.Brush.Parameters.TryGet<TipShape>(); // TryGet: never creates on the render thread
        TipKind kind = tip?.Kind ?? TipKind.Round;
        if (kind == TipKind.Image && tip?.Image is null) kind = TipKind.Round;

        strokeBuffer.Bind();
        GL.Enable(EnableCap.Blend);
        GL.BlendFunc(BlendingFactor.One, BlendingFactor.OneMinusSrcAlpha);

        _shader.Use();
        _shader.SetVector2("uCanvas", new Vector2(strokeBuffer.Width, strokeBuffer.Height));
        _shader.SetVector4("uColor", batch.Brush.Color);
        _shader.SetFloat("uHardness", batch.Brush.Hardness);
        _shader.SetInt("uKind", (int)kind);
        _shader.SetInt("uTip", 0);
        _shader.SetInt("uPass", 0);
        if (kind == TipKind.Image)
        {
            GL.ActiveTexture(TextureUnit.Texture0);
            GL.BindTexture(TextureTarget.Texture2D, TextureFor(tip!.Image!));
        }

        TextureBrush? texture = batch.Brush.Parameters.TryGet<TextureBrush>();
        bool textured = texture is { Enabled: true, Pattern: not null };
        _shader.SetInt("uTexOn", textured ? 1 : 0);
        _shader.SetInt("uPattern", 1);
        if (textured)
        {
            TexturePattern pattern = texture!.Pattern!;
            _shader.SetVector2("uPatternSize", new Vector2(pattern.Width, pattern.Height));
            _shader.SetVector4("uTexParams", new Vector4(texture.Scale, texture.Brightness, texture.Contrast, texture.Invert ? 1f : 0f));
            _shader.SetInt("uTexMode", (int)texture.Mode);
            GL.ActiveTexture(TextureUnit.Texture1);
            GL.BindTexture(TextureTarget.Texture2D, PatternTextureFor(pattern));
            GL.ActiveTexture(TextureUnit.Texture0);
        }

        DualBrush? dual = batch.Brush.Parameters.TryGet<DualBrush>();
        bool dualOn = dual is { Enabled: true };
        _shader.SetInt("uDualOn", dualOn ? 1 : 0);
        NoiseBrush? noise = batch.Brush.Parameters.TryGet<NoiseBrush>();
        _shader.SetFloat("uNoise", noise is { Enabled: true } ? noise.Amount : 0f);
        if (dualOn)
        {
            DualParams d = dual!.ToParams();
            _shader.SetVector4("uDual", new Vector4(d.Size, d.Cell, d.Scatter, d.Hardness));
            _shader.SetIntVector3("uDualMode", d.Count, (int)d.Mode, d.PerTip ? 1 : 0);
        }

        GL.BindVertexArray(_vao);
        int copyCount = BindCopies(copies);
        GL.DrawArraysInstanced(PrimitiveType.TriangleStrip, 0, 4, count * copyCount);
        GL.Disable(EnableCap.Blend);

        if (capTarget is not null)
        {
            capTarget.Bind();
            _shader.SetInt("uPass", 1);
            GL.DrawArraysInstanced(PrimitiveType.TriangleStrip, 0, 4, count * copyCount); // instances are rasterized in order (spec behavior; not verified on a GPU here)
            _shader.SetInt("uPass", 0);
        }
    }

    /// <summary>Uploads the copy table and makes the per-dab attributes advance once every N instances (VertexAttribDivisor = N). Returns N. The VAO must be bound and the shader in use.</summary>
    private int BindCopies(IReadOnlyList<SymmetryCopy>? copies)
    {
        IReadOnlyList<SymmetryCopy> list = copies is { Count: > 0 } ? copies : [SymmetryCopy.Identity];
        if (list.Count > SymmetryCopies.Max) throw new ArgumentException($"At most {SymmetryCopies.Max} copies per dab.", nameof(copies));

        var linear = new float[SymmetryCopies.Max * 4];
        var pose = new float[SymmetryCopies.Max * 4];
        var flip = new float[SymmetryCopies.Max * 2];
        for (int i = 0; i < list.Count; i++)
        {
            SymmetryCopy c = list[i];
            (linear[i * 4], linear[i * 4 + 1], linear[i * 4 + 2], linear[i * 4 + 3]) = (c.M00, c.M01, c.M10, c.M11);
            (pose[i * 4], pose[i * 4 + 1], pose[i * 4 + 2], pose[i * 4 + 3]) = (c.Center.X, c.Center.Y, c.AngleSign, c.AngleOffset);
            (flip[i * 2], flip[i * 2 + 1]) = (c.ToggleX ? 1f : 0f, c.ToggleY ? 1f : 0f);
        }

        _shader.SetInt("uCopies", list.Count);
        GL.Uniform4(GL.GetUniformLocation(_shader.Handle, "uCopyLinear"), SymmetryCopies.Max, linear);
        GL.Uniform4(GL.GetUniformLocation(_shader.Handle, "uCopyPose"), SymmetryCopies.Max, pose);
        GL.Uniform2(GL.GetUniformLocation(_shader.Handle, "uCopyFlip"), SymmetryCopies.Max, flip);
        for (int attribute = 1; attribute <= 4; attribute++) GL.VertexAttribDivisor(attribute, list.Count);
        return list.Count;
    }

    private int PatternTextureFor(TexturePattern pattern)
    {
        if (_patternTextures.TryGetValue(pattern, out int existing)) return existing;

        int texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, texture);
        GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.R8, pattern.Width, pattern.Height, 0,
            PixelFormat.Red, PixelType.UnsignedByte, pattern.ToArray());
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Nearest); // nearest = same texel as the CPU reference
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Nearest);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.Repeat);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.Repeat);

        _patternTextures[pattern] = texture;
        return texture;
    }

    private int TextureFor(TipMask mask)
    {
        if (_tipTextures.TryGetValue(mask, out int existing)) return existing;

        int texture = GL.GenTexture();
        GL.BindTexture(TextureTarget.Texture2D, texture);
        GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1); // rows of R8 are not 4-byte aligned in general
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.R8, mask.Width, mask.Height, 0,
            PixelFormat.Red, PixelType.UnsignedByte, mask.ToArray());
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);

        _tipTextures[mask] = texture;
        return texture;
    }

    public void Dispose()
    {
        foreach (int texture in _tipTextures.Values) GL.DeleteTexture(texture);
        _tipTextures.Clear();
        foreach (int texture in _patternTextures.Values) GL.DeleteTexture(texture);
        _patternTextures.Clear();
        _shader.Dispose();
        GL.DeleteBuffer(_cornerVbo);
        GL.DeleteBuffer(_instanceVbo);
        GL.DeleteVertexArray(_vao);
    }
}

using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Artboards;
using PaintApp.Core.Compositing;
using PaintApp.Core.Documents;
using PaintApp.Core.Geometry;
using PaintApp.Core.Gpu;
using PaintApp.Core.Layers;

namespace PaintApp.Rendering;

/// <summary>
/// GPU twin of <see cref="TreeCompositor"/> (lesson 18b). It walks the tree recursively and draws into <see cref="RenderTarget"/>s:
///   layer              : one quad, shader multiplies by Opacity * mask luma, then Over (Normal) or compositePremul with a backdrop copy.
///   isolated group     : children into a cleared work target of the next depth, then that target is drawn like a layer.
///   Pass Through group : copy the current target twice (base + work), draw the children into work, then out = mix(base, work, k).
/// Two targets per nesting depth are created on demand and reused (so nesting depth N costs about 2N full-size textures).
/// COMPILED ONLY: no shader here has run on a GPU, and the CPU/GPU equality test is lesson 26.
/// </summary>
public sealed class GpuTreeCompositor : IDisposable
{
    private const string VertexSource = """
        #version 330 core
        layout(location = 0) in vec2 aCorner;   // 0..1
        out vec2 vUv;
        void main()
        {
            vUv = aCorner;
            gl_Position = vec4(aCorner * 2.0 - 1.0, 0.0, 1.0);
        }
        """;

    private const string MaskGlsl = """
        uniform sampler2D uMask;
        uniform int uHasMask;
        float maskAmount(vec2 uv)
        {
            if (uHasMask == 0) return 1.0;
            return clamp(dot(texture(uMask, uv).rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);   // = LayerMask.Coverage
        }
        """;

    private static readonly string LayerFragment = """
        #version 330 core
        in vec2 vUv;
        uniform sampler2D uLayer;       // premultiplied alpha
        uniform sampler2D uBackdrop;    // copy of what is below (read only when uBlend != 0)
        uniform float uOpacity;
        uniform int uBlend;
        out vec4 FragColor;

        // @MASK@
        // @BLEND@

        void main()
        {
            vec4 s = texture(uLayer, vUv) * (uOpacity * maskAmount(vUv));
            FragColor = uBlend == 0 ? s : compositePremul(s, texture(uBackdrop, vUv), uBlend);
        }
        """.Replace("// @MASK@", MaskGlsl).Replace(BlendGlsl.Marker, BlendGlsl.Source);

    private static readonly string MixFragment = """
        #version 330 core
        in vec2 vUv;
        uniform sampler2D uBase;        // the target as it was before the group
        uniform sampler2D uFull;        // the target after the group's children were drawn onto a copy of it
        uniform float uOpacity;
        out vec4 FragColor;

        // @MASK@

        void main()
        {
            float k = uOpacity * maskAmount(vUv);
            FragColor = mix(texture(uBase, vUv), texture(uFull, vUv), k);   // premultiplied lerp, same as Vector4.Lerp on the CPU
        }
        """.Replace("// @MASK@", MaskGlsl);

    /// <summary>The GLSL texts, public only so a test can check that they match the C# reference (no OpenGL call is made).</summary>
    public static string LayerFragmentSource => LayerFragment;

    public static string MixFragmentSource => MixFragment;

    private readonly ShaderProgram _layerShader = new(VertexSource, LayerFragment);
    private readonly ShaderProgram _mixShader = new(VertexSource, MixFragment);
    private readonly List<RenderTarget?> _pool = [];
    private readonly int _vao;
    private readonly int _vbo;
    private RenderTarget? _backdrop;   // backdrop copy for non-Normal blend modes
    private PixelRect _all;

    public GpuTreeCompositor()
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

    /// <summary>All layers and masks must use <see cref="GpuLayerSurface"/>.</summary>
    public void Flatten(LayerGroup root, RenderTarget target)
    {
        _all = new PixelRect(0, 0, target.Width, target.Height);
        GL.Disable(EnableCap.ScissorTest);
        Prepare(target);
        target.Clear(0f, 0f, 0f, 0f);
        DrawChildren(root.Children, target, 0);
        GpuBlendState.Off();
    }

    /// <summary>
    /// Lesson 39: the GPU twin of <see cref="ArtboardCompositor.FlattenPixel"/>. Loose nodes are drawn as in <see cref="Flatten"/>, never clipped; an artboard is drawn
    /// like an isolated group whose work target starts as the board's BACKGROUND (not transparent) and whose final quad is clipped to the board's bounds with
    /// the scissor test (our design; the CPU reference is <see cref="ArtboardCompositor"/>). The board's opacity, blend mode and mask apply to background + content together.
    /// </summary>
    public void FlattenDocument(PaintDocument document, RenderTarget target)
    {
        _all = new PixelRect(0, 0, target.Width, target.Height);
        GL.Disable(EnableCap.ScissorTest);
        Prepare(target);
        target.Clear(0f, 0f, 0f, 0f);
        foreach (ILayerNode node in document.Tree.Root.Children)
        {
            if (!node.Visible || node.Opacity <= 0f) continue;
            if (document.Artboards.Of(node) is { } board) DrawArtboard(board, target);
            else DrawChildren([node], target, 0);
        }

        GpuBlendState.Off();
    }

    private void DrawArtboard(Artboard board, RenderTarget target)
    {
        RenderTarget work = Slot(0, target);
        Prepare(work);
        System.Numerics.Vector4 background = board.Background.Premultiplied;
        work.Clear(background.X, background.Y, background.Z, background.W);
        DrawChildren(board.Group.Children, work, 1);

        PixelRect box = GlRect.ToBottomLeft(board.Bounds, target.Height);
        GL.Enable(EnableCap.ScissorTest);
        GL.Scissor(box.X, box.Y, box.Width, box.Height);
        DrawQuad(target, work.Texture, board.Group, board.Group.BlendMode);
        GL.Disable(EnableCap.ScissorTest);
    }

    private void DrawChildren(IReadOnlyList<ILayerNode> nodes, RenderTarget target, int depth)
    {
        foreach (ILayerNode node in nodes)
        {
            if (!node.Visible || node.Opacity <= 0f) continue;

            switch (node)
            {
                case Layer layer:
                    DrawQuad(target, SurfaceOf(layer.Surface).Target.Texture, layer, layer.BlendMode);
                    break;

                case LayerGroup { PassThrough: true } group:
                {
                    RenderTarget work = Slot(2 * depth, target);
                    RenderTarget baseCopy = Slot(2 * depth + 1, target);
                    target.CopyTo(baseCopy, _all);
                    target.CopyTo(work, _all);
                    DrawChildren(group.Children, work, depth + 1);
                    DrawMix(target, baseCopy, work, group);
                    break;
                }

                case LayerGroup group:
                {
                    RenderTarget work = Slot(2 * depth, target);
                    Prepare(work);
                    work.Clear(0f, 0f, 0f, 0f);
                    DrawChildren(group.Children, work, depth + 1);
                    DrawQuad(target, work.Texture, group, group.BlendMode);
                    break;
                }

                default:
                    throw new NotSupportedException($"Unknown node type {node.GetType().Name}.");
            }
        }
    }

    private void DrawQuad(RenderTarget target, int texture, ILayerNode node, BlendMode mode)
    {
        Prepare(target);
        if (mode == BlendMode.Normal)
        {
            GpuBlendState.UseOver();
        }
        else
        {
            _backdrop ??= new RenderTarget(target.Width, target.Height);
            target.CopyTo(_backdrop, _all);
            Prepare(target);   // CopyTo changed the bound framebuffer
            GpuBlendState.Off();
            GL.ActiveTexture(TextureUnit.Texture1);
            GL.BindTexture(TextureTarget.Texture2D, _backdrop.Texture);
        }

        _layerShader.Use();
        _layerShader.SetInt("uLayer", 0);
        _layerShader.SetInt("uBackdrop", 1);
        _layerShader.SetInt("uMask", 2);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, texture);
        _layerShader.SetInt("uHasMask", BindMask(node));
        _layerShader.SetInt("uBlend", (int)mode);
        _layerShader.SetFloat("uOpacity", node.Opacity);
        GL.BindVertexArray(_vao);
        GL.DrawArrays(PrimitiveType.TriangleStrip, 0, 4);
    }

    private void DrawMix(RenderTarget target, RenderTarget baseCopy, RenderTarget full, LayerGroup group)
    {
        Prepare(target);
        GpuBlendState.Off();   // the shader writes the final color itself
        _mixShader.Use();
        _mixShader.SetInt("uBase", 0);
        _mixShader.SetInt("uFull", 1);
        _mixShader.SetInt("uMask", 2);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, baseCopy.Texture);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.Texture2D, full.Texture);
        _mixShader.SetInt("uHasMask", BindMask(group));
        _mixShader.SetFloat("uOpacity", group.Opacity);
        GL.BindVertexArray(_vao);
        GL.DrawArrays(PrimitiveType.TriangleStrip, 0, 4);
    }

    /// <summary>Binds the node's mask to texture unit 2 and returns 1, or returns 0 when there is no enabled mask.</summary>
    private static int BindMask(ILayerNode node)
    {
        if (node.Mask is not { Enabled: true } mask) return 0;

        GL.ActiveTexture(TextureUnit.Texture2);
        GL.BindTexture(TextureTarget.Texture2D, SurfaceOf(mask.Surface).Target.Texture);
        GL.ActiveTexture(TextureUnit.Texture0);
        return 1;
    }

    private static void Prepare(RenderTarget target)
    {
        target.Bind();
        GL.Viewport(0, 0, target.Width, target.Height);
    }

    private RenderTarget Slot(int index, RenderTarget like)
    {
        while (_pool.Count <= index) _pool.Add(null);
        return _pool[index] ??= new RenderTarget(like.Width, like.Height);
    }

    private static GpuLayerSurface SurfaceOf(ILayerSurface surface) =>
        surface as GpuLayerSurface ?? throw new NotSupportedException("The GPU compositor needs GpuLayerSurface surfaces.");

    public void Dispose()
    {
        foreach (RenderTarget? target in _pool) target?.Dispose();
        _backdrop?.Dispose();
        _layerShader.Dispose();
        _mixShader.Dispose();
        GL.DeleteBuffer(_vbo);
        GL.DeleteVertexArray(_vao);
    }
}

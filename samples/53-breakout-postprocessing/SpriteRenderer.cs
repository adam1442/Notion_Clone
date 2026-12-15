using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

public sealed class SpriteRenderer : IDisposable
{
    private readonly Shader _shader;
    private int _quadVao;
    private int _vbo;

    // constructor (inits shaders/shapes)
    public SpriteRenderer(Shader shader)
    {
        _shader = shader;
        InitRenderData();
    }

    /// <summary>Renders a defined quad textured with given sprite.</summary>
    public void DrawSprite(Texture2D texture, Vector2 position, Vector2? size = null, float rotate = 0.0f, Vector3? color = null)
    {
        Vector2 spriteSize = size ?? new Vector2(10.0f, 10.0f);
        Vector3 spriteColor = color ?? Vector3.One;

        // prepare transformations
        _shader.Use();
        // OpenTK uses row vectors: the matrices are multiplied in the order in which they are applied,
        // i.e. scale, then translate by -half, rotate, translate by +half and finally translate to the position
        // (GLM writes the same chain in reverse order: translate, translate, rotate, translate, scale).
        Matrix4 model =
            Matrix4.CreateScale(spriteSize.X, spriteSize.Y, 1.0f)
            * Matrix4.CreateTranslation(-0.5f * spriteSize.X, -0.5f * spriteSize.Y, 0.0f)
            * Matrix4.CreateRotationZ(MathHelper.DegreesToRadians(rotate))
            * Matrix4.CreateTranslation(0.5f * spriteSize.X, 0.5f * spriteSize.Y, 0.0f)
            * Matrix4.CreateTranslation(position.X, position.Y, 0.0f);

        _shader.SetMatrix4("model", model);
        _shader.SetVector3("spriteColor", spriteColor);

        GL.ActiveTexture(TextureUnit.Texture0);
        texture.Bind();

        GL.BindVertexArray(_quadVao);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
        GL.BindVertexArray(0);
    }

    /// <summary>Initializes and configures the quad's buffer and vertex attributes.</summary>
    private void InitRenderData()
    {
        // configure VAO/VBO
        float[] vertices =
        [
            // pos      // tex
            0.0f, 1.0f, 0.0f, 1.0f,
            1.0f, 0.0f, 1.0f, 0.0f,
            0.0f, 0.0f, 0.0f, 0.0f,

            0.0f, 1.0f, 0.0f, 1.0f,
            1.0f, 1.0f, 1.0f, 1.0f,
            1.0f, 0.0f, 1.0f, 0.0f,
        ];

        _quadVao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();

        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, vertices.Length * sizeof(float), vertices, BufferUsageHint.StaticDraw);

        GL.BindVertexArray(_quadVao);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 4, VertexAttribPointerType.Float, false, 4 * sizeof(float), 0);
        GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
        GL.BindVertexArray(0);
    }

    public void Dispose()
    {
        GL.DeleteVertexArray(_quadVao);
        GL.DeleteBuffer(_vbo);
    }
}

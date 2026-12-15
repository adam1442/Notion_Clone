using OpenTK.Graphics.OpenGL4;

namespace LearnOpenGL.IblIrradianceLesson;

/// <summary>A VAO with its buffers and a draw call (the C# counterpart of the original renderSphere() / renderCube() / renderQuad() helpers).</summary>
public sealed class GlMesh : IDisposable
{
    private readonly int _vao, _vbo, _ebo;
    private readonly int _count;
    private readonly PrimitiveType _primitive;
    private readonly bool _indexed;

    public GlMesh(float[] vertices, int[] attributeSizes, PrimitiveType primitive, uint[]? indices = null)
    {
        _primitive = primitive;
        int floatsPerVertex = attributeSizes.Sum();
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        GL.BindVertexArray(_vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, vertices.Length * sizeof(float), vertices, BufferUsageHint.StaticDraw);
        if (indices is not null)
        {
            _ebo = GL.GenBuffer();
            GL.BindBuffer(BufferTarget.ElementArrayBuffer, _ebo);
            GL.BufferData(BufferTarget.ElementArrayBuffer, indices.Length * sizeof(uint), indices, BufferUsageHint.StaticDraw);
            _indexed = true;
            _count = indices.Length;
        }
        else
        {
            _count = vertices.Length / floatsPerVertex;
        }

        int offset = 0;
        for (int i = 0; i < attributeSizes.Length; i++)
        {
            GL.EnableVertexAttribArray(i);
            GL.VertexAttribPointer(i, attributeSizes[i], VertexAttribPointerType.Float, false, floatsPerVertex * sizeof(float), offset * sizeof(float));
            offset += attributeSizes[i];
        }
        GL.BindVertexArray(0);
    }

    public void Draw()
    {
        GL.BindVertexArray(_vao);
        if (_indexed)
            GL.DrawElements(_primitive, _count, DrawElementsType.UnsignedInt, 0);
        else
            GL.DrawArrays(_primitive, 0, _count);
        GL.BindVertexArray(0);
    }

    public void Dispose()
    {
        GL.DeleteVertexArray(_vao);
        GL.DeleteBuffer(_vbo);
        if (_indexed)
            GL.DeleteBuffer(_ebo);
    }

    // ------------------------------------------------------------------------------------------------------------
    /// <summary>UV sphere (position, normal, texcoords), one long triangle strip: same construction as the original renderSphere().</summary>
    public static GlMesh CreateSphere()
    {
        const int xSegments = 64;
        const int ySegments = 64;

        var data = new List<float>();
        for (int x = 0; x <= xSegments; x++)
        {
            for (int y = 0; y <= ySegments; y++)
            {
                float xSegment = (float)x / xSegments;
                float ySegment = (float)y / ySegments;
                float xPos = MathF.Cos(xSegment * 2.0f * MathF.PI) * MathF.Sin(ySegment * MathF.PI);
                float yPos = MathF.Cos(ySegment * MathF.PI);
                float zPos = MathF.Sin(xSegment * 2.0f * MathF.PI) * MathF.Sin(ySegment * MathF.PI);

                data.AddRange([xPos, yPos, zPos]);   // position
                data.AddRange([xPos, yPos, zPos]);   // normal
                data.AddRange([xSegment, ySegment]); // texture coordinates
            }
        }

        var indices = new List<uint>();
        bool oddRow = false;
        for (int y = 0; y < ySegments; y++)
        {
            if (!oddRow) // even rows: y == 0, y == 2; and so on
            {
                for (int x = 0; x <= xSegments; x++)
                {
                    indices.Add((uint)(y * (xSegments + 1) + x));
                    indices.Add((uint)((y + 1) * (xSegments + 1) + x));
                }
            }
            else
            {
                for (int x = xSegments; x >= 0; x--)
                {
                    indices.Add((uint)((y + 1) * (xSegments + 1) + x));
                    indices.Add((uint)(y * (xSegments + 1) + x));
                }
            }
            oddRow = !oddRow;
        }

        return new GlMesh(data.ToArray(), [3, 3, 2], PrimitiveType.TriangleStrip, indices.ToArray());
    }

    /// <summary>1x1 cube (position, normal, texcoords), 36 vertices.</summary>
    public static GlMesh CreateCube() => new(CubeVertices, [3, 3, 2], PrimitiveType.Triangles);

    /// <summary>Screen-filling quad (position, texcoords) as a triangle strip.</summary>
    public static GlMesh CreateQuad() => new(
    [
        // positions        // texture Coords
        -1.0f,  1.0f, 0.0f, 0.0f, 1.0f,
        -1.0f, -1.0f, 0.0f, 0.0f, 0.0f,
         1.0f,  1.0f, 0.0f, 1.0f, 1.0f,
         1.0f, -1.0f, 0.0f, 1.0f, 0.0f,
    ], [3, 2], PrimitiveType.TriangleStrip);

    private static readonly float[] CubeVertices =
    [
    // back face
    -1.0f, -1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 0.0f, 0.0f, // bottom-left
    1.0f,  1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 1.0f, 1.0f, // top-right
    1.0f, -1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 1.0f, 0.0f, // bottom-right
    1.0f,  1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 1.0f, 1.0f, // top-right
    -1.0f, -1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 0.0f, 0.0f, // bottom-left
    -1.0f,  1.0f, -1.0f,  0.0f,  0.0f, -1.0f, 0.0f, 1.0f, // top-left
    // front face
    -1.0f, -1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 0.0f, 0.0f, // bottom-left
    1.0f, -1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 1.0f, 0.0f, // bottom-right
    1.0f,  1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 1.0f, 1.0f, // top-right
    1.0f,  1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 1.0f, 1.0f, // top-right
    -1.0f,  1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 0.0f, 1.0f, // top-left
    -1.0f, -1.0f,  1.0f,  0.0f,  0.0f,  1.0f, 0.0f, 0.0f, // bottom-left
    // left face
    -1.0f,  1.0f,  1.0f, -1.0f,  0.0f,  0.0f, 1.0f, 0.0f, // top-right
    -1.0f,  1.0f, -1.0f, -1.0f,  0.0f,  0.0f, 1.0f, 1.0f, // top-left
    -1.0f, -1.0f, -1.0f, -1.0f,  0.0f,  0.0f, 0.0f, 1.0f, // bottom-left
    -1.0f, -1.0f, -1.0f, -1.0f,  0.0f,  0.0f, 0.0f, 1.0f, // bottom-left
    -1.0f, -1.0f,  1.0f, -1.0f,  0.0f,  0.0f, 0.0f, 0.0f, // bottom-right
    -1.0f,  1.0f,  1.0f, -1.0f,  0.0f,  0.0f, 1.0f, 0.0f, // top-right
    // right face
    1.0f,  1.0f,  1.0f,  1.0f,  0.0f,  0.0f, 1.0f, 0.0f, // top-left
    1.0f, -1.0f, -1.0f,  1.0f,  0.0f,  0.0f, 0.0f, 1.0f, // bottom-right
    1.0f,  1.0f, -1.0f,  1.0f,  0.0f,  0.0f, 1.0f, 1.0f, // top-right
    1.0f, -1.0f, -1.0f,  1.0f,  0.0f,  0.0f, 0.0f, 1.0f, // bottom-right
    1.0f,  1.0f,  1.0f,  1.0f,  0.0f,  0.0f, 1.0f, 0.0f, // top-left
    1.0f, -1.0f,  1.0f,  1.0f,  0.0f,  0.0f, 0.0f, 0.0f, // bottom-left
    // bottom face
    -1.0f, -1.0f, -1.0f,  0.0f, -1.0f,  0.0f, 0.0f, 1.0f, // top-right
    1.0f, -1.0f, -1.0f,  0.0f, -1.0f,  0.0f, 1.0f, 1.0f, // top-left
    1.0f, -1.0f,  1.0f,  0.0f, -1.0f,  0.0f, 1.0f, 0.0f, // bottom-left
    1.0f, -1.0f,  1.0f,  0.0f, -1.0f,  0.0f, 1.0f, 0.0f, // bottom-left
    -1.0f, -1.0f,  1.0f,  0.0f, -1.0f,  0.0f, 0.0f, 0.0f, // bottom-right
    -1.0f, -1.0f, -1.0f,  0.0f, -1.0f,  0.0f, 0.0f, 1.0f, // top-right
    // top face
    -1.0f,  1.0f, -1.0f,  0.0f,  1.0f,  0.0f, 0.0f, 1.0f, // top-left
    1.0f,  1.0f , 1.0f,  0.0f,  1.0f,  0.0f, 1.0f, 0.0f, // bottom-right
    1.0f,  1.0f, -1.0f,  0.0f,  1.0f,  0.0f, 1.0f, 1.0f, // top-right
    1.0f,  1.0f,  1.0f,  0.0f,  1.0f,  0.0f, 1.0f, 0.0f, // bottom-right
    -1.0f,  1.0f, -1.0f,  0.0f,  1.0f,  0.0f, 0.0f, 1.0f, // top-left
    -1.0f,  1.0f,  1.0f,  0.0f,  1.0f,  0.0f, 0.0f, 0.0f  // bottom-left
    ];
}

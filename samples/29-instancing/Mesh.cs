using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;

namespace LearnOpenGL.InstancingLesson;

/// <summary>One vertex: position, normal and texture coordinates (8 floats = 32 bytes, laid out sequentially).</summary>
[StructLayout(LayoutKind.Sequential)]
public struct Vertex
{
    public Vector3 Position;
    public Vector3 Normal;
    public Vector2 TexCoords;
}

/// <summary>A texture of a mesh: the OpenGL id, its type ("texture_diffuse"/"texture_specular") and the path it was loaded from.</summary>
public struct Texture
{
    public int Id;
    public string Type;
    public string Path; // we store the path of the texture to compare with other textures
}

public sealed class Mesh : IDisposable
{
    // mesh data
    public Vertex[] Vertices { get; }
    public uint[] Indices { get; }
    public List<Texture> Textures { get; }

    // render data
    private int _vao, _vbo, _ebo;

    /// <summary>The VAO is public in this lesson (the original C++ makes it public too) so we can add the instanced matrix attributes to it.</summary>
    public int Vao => _vao;

    public Mesh(Vertex[] vertices, uint[] indices, List<Texture> textures)
    {
        Vertices = vertices;
        Indices = indices;
        Textures = textures;

        // now that we have all the required data, set the vertex buffers and its attribute pointers.
        SetupMesh();
    }

    // render the mesh
    public void Draw(Shader shader)
    {
        // bind appropriate textures
        int diffuseNr = 1;
        int specularNr = 1;
        for (int i = 0; i < Textures.Count; i++)
        {
            GL.ActiveTexture(TextureUnit.Texture0 + i); // activate proper texture unit before binding
            // retrieve texture number (the N in texture_diffuseN)
            string number = string.Empty;
            string name = Textures[i].Type;
            if (name == "texture_diffuse")
                number = (diffuseNr++).ToString();
            else if (name == "texture_specular")
                number = (specularNr++).ToString();

            shader.SetInt("material." + name + number, i);
            GL.BindTexture(TextureTarget.Texture2D, Textures[i].Id);
        }
        GL.ActiveTexture(TextureUnit.Texture0);

        // draw mesh
        GL.BindVertexArray(_vao);
        GL.DrawElements(PrimitiveType.Triangles, Indices.Length, DrawElementsType.UnsignedInt, 0);
        GL.BindVertexArray(0);
    }

    private void SetupMesh()
    {
        // create buffers/arrays
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        _ebo = GL.GenBuffer();

        GL.BindVertexArray(_vao);
        // load data into vertex buffers
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        // A great thing about structs is that their memory layout is sequential for all their items.
        // The effect is that we can simply pass a pointer to the struct and it translates perfectly to a Vector3/Vector2 array
        // which again translates to 3/2 floats which translates to a byte array.
        int stride = Unsafe.SizeOf<Vertex>(); // 32 bytes
        GL.BufferData(BufferTarget.ArrayBuffer, Vertices.Length * stride, Vertices, BufferUsageHint.StaticDraw);

        GL.BindBuffer(BufferTarget.ElementArrayBuffer, _ebo);
        GL.BufferData(BufferTarget.ElementArrayBuffer, Indices.Length * sizeof(uint), Indices, BufferUsageHint.StaticDraw);

        // set the vertex attribute pointers
        // vertex positions
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, stride, 0);
        // vertex normals
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, stride,
            (int)Marshal.OffsetOf<Vertex>(nameof(Vertex.Normal)));
        // vertex texture coords
        GL.EnableVertexAttribArray(2);
        GL.VertexAttribPointer(2, 2, VertexAttribPointerType.Float, false, stride,
            (int)Marshal.OffsetOf<Vertex>(nameof(Vertex.TexCoords)));

        GL.BindVertexArray(0);
    }

    /// <summary>Frees the GL buffers. Call with the context current.</summary>
    public void Dispose()
    {
        GL.DeleteVertexArray(_vao);
        GL.DeleteBuffer(_vbo);
        GL.DeleteBuffer(_ebo);
    }
}

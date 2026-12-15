using System.IO;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;

namespace LearnOpenGL.Shared;

/// <summary>
/// C# port of LearnOpenGL's <c>Shader</c> class (shader_s.h): reads GLSL from disk, compiles, links and wraps a program.
/// Since the Geometry Shader lesson the constructor also accepts an optional geometry shader file.
/// Every method that talks to OpenGL must be called while the GLWpfControl context is current (i.e. inside Render).
/// </summary>
public sealed class Shader : IDisposable
{
    /// <summary>The program ID.</summary>
    public int Id { get; }

    /// <summary>Constructor reads and builds the shader.</summary>
    public Shader(string vertexPath, string fragmentPath, string? geometryPath = null)
    {
        // 1. retrieve the vertex/fragment source code from filePath
        string vertexCode, fragmentCode;
        string? geometryCode = null;
        try
        {
            vertexCode = File.ReadAllText(vertexPath);
            fragmentCode = File.ReadAllText(fragmentPath);
            if (geometryPath is not null)
                geometryCode = File.ReadAllText(geometryPath);
        }
        catch (IOException e)
        {
            throw new InvalidOperationException("ERROR::SHADER::FILE_NOT_SUCCESFULLY_READ", e);
        }

        // 2. compile shaders
        int vertex = Compile(ShaderType.VertexShader, vertexCode);
        int fragment = Compile(ShaderType.FragmentShader, fragmentCode);
        int geometry = geometryCode is null ? 0 : Compile(ShaderType.GeometryShader, geometryCode);

        // shader Program
        Id = GL.CreateProgram();
        GL.AttachShader(Id, vertex);
        GL.AttachShader(Id, fragment);
        if (geometry != 0)
            GL.AttachShader(Id, geometry);
        GL.LinkProgram(Id);
        // print linking errors if any
        GL.GetProgram(Id, GetProgramParameterName.LinkStatus, out int success);
        if (success == 0)
            throw new InvalidOperationException($"ERROR::SHADER::PROGRAM::LINKING_FAILED\n{GL.GetProgramInfoLog(Id)}");

        // delete the shaders as they're linked into our program now and no longer necessary
        GL.DeleteShader(vertex);
        GL.DeleteShader(fragment);
        if (geometry != 0)
            GL.DeleteShader(geometry);
    }

    private static int Compile(ShaderType type, string source)
    {
        int shader = GL.CreateShader(type);
        GL.ShaderSource(shader, source);
        GL.CompileShader(shader);
        // print compile errors if any
        GL.GetShader(shader, ShaderParameter.CompileStatus, out int success);
        if (success == 0)
            throw new InvalidOperationException($"ERROR::SHADER::{type}::COMPILATION_FAILED\n{GL.GetShaderInfoLog(shader)}");
        return shader;
    }

    /// <summary>Use/activate the shader.</summary>
    public void Use() => GL.UseProgram(Id);

    // utility uniform functions
    public void SetBool(string name, bool value) => GL.Uniform1(GL.GetUniformLocation(Id, name), value ? 1 : 0);

    public void SetInt(string name, int value) => GL.Uniform1(GL.GetUniformLocation(Id, name), value);

    public void SetFloat(string name, float value) => GL.Uniform1(GL.GetUniformLocation(Id, name), value);

    /// <summary>Sets a <c>vec2</c> uniform (added in the Instancing lesson; the C# counterpart of <c>setVec2</c>).</summary>
    public void SetVector2(string name, Vector2 value) =>
        GL.Uniform2(GL.GetUniformLocation(Id, name), value.X, value.Y);

    /// <summary>Sets a <c>vec3</c> uniform (added in the Lighting chapters; the C# counterpart of <c>setVec3</c>).</summary>
    public void SetVector4(string name, Vector4 value) => GL.Uniform4(GL.GetUniformLocation(Id, name), value);

    public void SetVector3(string name, float x, float y, float z) =>
        GL.Uniform3(GL.GetUniformLocation(Id, name), x, y, z);

    /// <summary>Sets a <c>vec3</c> uniform from an OpenTK <see cref="Vector3"/>.</summary>
    public void SetVector3(string name, Vector3 value) =>
        GL.Uniform3(GL.GetUniformLocation(Id, name), value.X, value.Y, value.Z);

    /// <summary>
    /// Uploads a 4x4 matrix. OpenTK's Matrix4 is stored row by row, and its translation sits in the 4th ROW (M41..M43),
    /// which in memory is exactly the layout OpenGL calls "column-major", so transpose stays false (see the Transformations lesson).
    /// </summary>
    public void SetMatrix4(string name, Matrix4 matrix) =>
        GL.UniformMatrix4(GL.GetUniformLocation(Id, name), false, ref matrix);

    /// <summary>Frees the GL program. Call with the context current (see MainWindow.Window_Closing).</summary>
    public void Dispose() => GL.DeleteProgram(Id);
}

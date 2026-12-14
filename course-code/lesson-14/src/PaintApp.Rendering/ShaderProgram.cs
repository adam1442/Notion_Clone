using System.Numerics;
using OpenTK.Graphics.OpenGL4;

namespace PaintApp.Rendering;

/// <summary>Compiled + linked GLSL program. Must be created while a GL context is current.</summary>
public sealed class ShaderProgram : IDisposable
{
    private readonly Dictionary<string, int> _uniforms = new();

    public int Handle { get; }

    public ShaderProgram(string vertexSource, string fragmentSource)
    {
        int vs = Compile(ShaderType.VertexShader, vertexSource);
        int fs = Compile(ShaderType.FragmentShader, fragmentSource);

        Handle = GL.CreateProgram();
        GL.AttachShader(Handle, vs);
        GL.AttachShader(Handle, fs);
        GL.LinkProgram(Handle);

        GL.GetProgram(Handle, GetProgramParameterName.LinkStatus, out int linked);
        if (linked == 0)
            throw new InvalidOperationException("Shader link failed: " + GL.GetProgramInfoLog(Handle));

        GL.DetachShader(Handle, vs);
        GL.DetachShader(Handle, fs);
        GL.DeleteShader(vs);
        GL.DeleteShader(fs);
    }

    public void Use() => GL.UseProgram(Handle);

    public void SetInt(string name, int value) => GL.Uniform1(Location(name), value);

    public void SetFloat(string name, float value) => GL.Uniform1(Location(name), value);

    public void SetVector2(string name, Vector2 v) => GL.Uniform2(Location(name), v.X, v.Y);

    public void SetVector3(string name, Vector3 v) => GL.Uniform3(Location(name), v.X, v.Y, v.Z);

    public void SetIntVector3(string name, int x, int y, int z) => GL.Uniform3(Location(name), x, y, z);

    public void SetVector4(string name, Vector4 v) => GL.Uniform4(Location(name), v.X, v.Y, v.Z, v.W);

    private int Location(string name)
    {
        if (!_uniforms.TryGetValue(name, out int location))
        {
            location = GL.GetUniformLocation(Handle, name);
            _uniforms[name] = location; // -1 is cached too: GL silently ignores uniform calls with -1
        }
        return location;
    }

    private static int Compile(ShaderType type, string source)
    {
        int shader = GL.CreateShader(type);
        GL.ShaderSource(shader, source);
        GL.CompileShader(shader);

        GL.GetShader(shader, ShaderParameter.CompileStatus, out int ok);
        if (ok == 0)
            throw new InvalidOperationException($"{type} compile failed: {GL.GetShaderInfoLog(shader)}");
        return shader;
    }

    public void Dispose() => GL.DeleteProgram(Handle);
}

using System.IO;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using StbImageSharp;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

/// <summary>
/// A static singleton ResourceManager class that hosts several functions to load Textures and Shaders.
/// Each loaded texture and/or shader is also stored for future reference by string handles.
/// All functions and resources are static and no public constructor is defined.
/// </summary>
public static class ResourceManager
{
    // resource storage
    private static readonly Dictionary<string, Shader> Shaders = [];
    private static readonly Dictionary<string, Texture2D> Textures = [];

    /// <summary>Loads (and generates) a shader program from file loading vertex, fragment (and geometry) shader's source code. If gShaderFile is not null, it also loads a geometry shader.</summary>
    public static Shader LoadShader(string vShaderFile, string fShaderFile, string? gShaderFile, string name)
    {
        Shaders[name] = new Shader(vShaderFile, fShaderFile, gShaderFile);
        return Shaders[name];
    }

    /// <summary>Retrieves a stored shader.</summary>
    public static Shader GetShader(string name) => Shaders[name];

    /// <summary>Loads (and generates) a texture from file.</summary>
    public static Texture2D LoadTexture(string file, bool alpha, string name)
    {
        Textures[name] = LoadTextureFromFile(file, alpha);
        return Textures[name];
    }

    /// <summary>Retrieves a stored texture.</summary>
    public static Texture2D GetTexture(string name) => Textures[name];

    /// <summary>(Properly) de-allocates all loaded resources.</summary>
    public static void Clear()
    {
        foreach (Shader shader in Shaders.Values)
            shader.Dispose();
        foreach (Texture2D texture in Textures.Values)
            texture.Dispose();
        Shaders.Clear();
        Textures.Clear();
    }

    private static Texture2D LoadTextureFromFile(string file, bool alpha)
    {
        // create texture object
        Texture2D texture = new();
        if (alpha)
        {
            texture.InternalFormat = PixelInternalFormat.Rgba;
            texture.ImageFormat = PixelFormat.Rgba;
        }
        // load image (the loader is asked for the same number of channels that the texture format expects)
        using FileStream stream = File.OpenRead(file);
        ImageResult image = ImageResult.FromStream(stream, alpha ? ColorComponents.RedGreenBlueAlpha : ColorComponents.RedGreenBlue);
        // now generate texture
        texture.Generate(image.Width, image.Height, image.Data);
        return texture;
    }
}

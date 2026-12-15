using OpenTK.Graphics.OpenGL4;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

/// <summary>
/// Texture2D is able to store and configure a texture in OpenGL.
/// It also hosts utility functions for easy management.
/// </summary>
public sealed class Texture2D : IDisposable
{
    // holds the ID of the texture object, used for all texture operations to reference to this particular texture
    public int Id { get; }
    // texture image dimensions
    public int Width { get; private set; }  // width of loaded image in pixels
    public int Height { get; private set; } // height of loaded image in pixels
    // texture format
    public PixelInternalFormat InternalFormat { get; set; } = PixelInternalFormat.Rgb; // format of texture object
    public PixelFormat ImageFormat { get; set; } = PixelFormat.Rgb;                    // format of loaded image
    // texture configuration
    public TextureWrapMode WrapS { get; set; } = TextureWrapMode.Repeat; // wrapping mode on S axis
    public TextureWrapMode WrapT { get; set; } = TextureWrapMode.Repeat; // wrapping mode on T axis
    public TextureMinFilter FilterMin { get; set; } = TextureMinFilter.Linear; // filtering mode if texture pixels < screen pixels
    public TextureMagFilter FilterMax { get; set; } = TextureMagFilter.Linear; // filtering mode if texture pixels > screen pixels

    // constructor (sets default texture modes)
    public Texture2D() => Id = GL.GenTexture();

    /// <summary>Generates texture from image data.</summary>
    public void Generate(int width, int height, byte[]? data)
    {
        Width = width;
        Height = height;
        // create Texture
        GL.BindTexture(TextureTarget.Texture2D, Id);
        GL.TexImage2D(TextureTarget.Texture2D, 0, InternalFormat, width, height, 0, ImageFormat, PixelType.UnsignedByte, data);
        // set Texture wrap and filter modes
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)WrapS);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)WrapT);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)FilterMin);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)FilterMax);
        // unbind texture
        GL.BindTexture(TextureTarget.Texture2D, 0);
    }

    /// <summary>Binds the texture as the current active GL_TEXTURE_2D texture object.</summary>
    public void Bind() => GL.BindTexture(TextureTarget.Texture2D, Id);

    public void Dispose() => GL.DeleteTexture(Id);
}

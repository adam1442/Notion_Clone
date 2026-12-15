using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows;
using FreeTypeSharp;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using ContextProfile = OpenTK.Windowing.Common.ContextProfile; // (a plain "using OpenTK.Windowing.Common;" can make WPF types ambiguous)
using OpenTK.Wpf;
using static FreeTypeSharp.FT;

namespace LearnOpenGL.TextRenderingLesson;

public partial class MainWindow : Window
{
    /// <summary>Holds all state information relevant to a character as loaded using FreeType.</summary>
    private readonly record struct Character(
        int TextureId,   // ID handle of the glyph texture
        Vector2i Size,   // Size of glyph
        Vector2i Bearing, // Offset from baseline to left/top of glyph
        int Advance);    // Horizontal offset to advance to next glyph (in 1/64 pixels)

    private readonly Dictionary<char, Character> _characters = [];
    private Shader _shader = null!;
    private int _vao, _vbo;
    private readonly float[] _quad = new float[6 * 4]; // reused for every glyph
    private bool _initialized;

    public MainWindow()
    {
        InitializeComponent();
        GlControl.Start(new GLWpfControlSettings
        {
            MajorVersion = 3,
            MinorVersion = 3,
            Profile = ContextProfile.Core,
        });
    }

    private unsafe void Initialize()
    {
        // OpenGL state
        GL.Enable(EnableCap.CullFace);
        GL.Enable(EnableCap.Blend);
        GL.BlendFunc(BlendingFactor.SrcAlpha, BlendingFactor.OneMinusSrcAlpha);

        // compile and setup the shader
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        _shader = new Shader(Path.Combine(shaderDir, "text.vs"), Path.Combine(shaderDir, "text.fs"));

        // FreeType
        FT_LibraryRec_* ft;
        if (FT_Init_FreeType(&ft) != FT_Error.FT_Err_Ok)
            throw new InvalidOperationException("ERROR::FREETYPE: Could not init FreeType Library");

        // find path to font
        string fontName = Path.Combine(AppContext.BaseDirectory, "fonts", "Antonio-Bold.ttf");
        if (!File.Exists(fontName))
            throw new FileNotFoundException("ERROR::FREETYPE: Failed to load font_name", fontName);

        // load font as face
        FT_FaceRec_* face;
        byte[] fontNameAnsi = Encoding.UTF8.GetBytes(fontName + "\0");
        fixed (byte* fontNamePtr = fontNameAnsi)
        {
            if (FT_New_Face(ft, fontNamePtr, 0, &face) != FT_Error.FT_Err_Ok)
                throw new InvalidOperationException("ERROR::FREETYPE: Failed to load font");
        }

        // set size to load glyphs as
        FT_Set_Pixel_Sizes(face, 0, 48);

        // disable byte-alignment restriction
        GL.PixelStore(PixelStoreParameter.UnpackAlignment, 1);

        // load first 128 characters of ASCII set
        for (int c = 0; c < 128; c++)
        {
            // Load character glyph
            if (FT_Load_Char(face, (nuint)c, FT_LOAD.FT_LOAD_RENDER) != FT_Error.FT_Err_Ok)
            {
                System.Diagnostics.Debug.WriteLine("ERROR::FREETYTPE: Failed to load Glyph");
                continue;
            }
            FT_GlyphSlotRec_* glyph = face->glyph;

            // generate texture
            int texture = GL.GenTexture();
            GL.BindTexture(TextureTarget.Texture2D, texture);
            GL.TexImage2D(TextureTarget.Texture2D, 0, (PixelInternalFormat)PixelFormat.Red, // GL_RED
                (int)glyph->bitmap.width, (int)glyph->bitmap.rows, 0,
                PixelFormat.Red, PixelType.UnsignedByte, (IntPtr)glyph->bitmap.buffer);
            // set texture options
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
            // now store character for later use
            _characters[(char)c] = new Character(
                texture,
                new Vector2i((int)glyph->bitmap.width, (int)glyph->bitmap.rows),
                new Vector2i(glyph->bitmap_left, glyph->bitmap_top),
                (int)glyph->advance.x);
        }
        GL.BindTexture(TextureTarget.Texture2D, 0);

        // destroy FreeType once we're finished
        FT_Done_Face(face);
        FT_Done_FreeType(ft);

        // configure VAO/VBO for texture quads
        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        GL.BindVertexArray(_vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferData(BufferTarget.ArrayBuffer, sizeof(float) * 6 * 4, IntPtr.Zero, BufferUsageHint.DynamicDraw);
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 4, VertexAttribPointerType.Float, false, 4 * sizeof(float), 0);
        GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
        GL.BindVertexArray(0);

        _initialized = true;
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        Vector2i size = GlControl.PixelSize;
        if (size.X == 0 || size.Y == 0)
            return;

        if (!_initialized)
            Initialize();

        GL.Viewport(0, 0, size.X, size.Y);
        GL.ClearColor(0.2f, 0.3f, 0.3f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit);

        // the orthographic projection follows the size of the control, so coordinates stay in pixels (0,0 = bottom-left)
        Matrix4 projection = Matrix4.CreateOrthographicOffCenter(0.0f, size.X, 0.0f, size.Y, -1.0f, 1.0f);
        _shader.Use();
        _shader.SetMatrix4("projection", projection);

        RenderText(_shader, "This is sample text", 25.0f, 25.0f, 1.0f, new Vector3(0.5f, 0.8f, 0.2f));
        RenderText(_shader, "(C) LearnOpenGL.com", size.X - 260.0f, size.Y - 30.0f, 0.5f, new Vector3(0.3f, 0.7f, 0.9f));
    }

    /// <summary>Render line of text.</summary>
    private void RenderText(Shader shader, string text, float x, float y, float scale, Vector3 color)
    {
        // activate corresponding render state
        shader.Use();
        shader.SetVector3("textColor", color);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindVertexArray(_vao);

        // iterate through all characters
        foreach (char c in text)
        {
            if (!_characters.TryGetValue(c, out Character ch))
                continue;

            float xpos = x + ch.Bearing.X * scale;
            float ypos = y - (ch.Size.Y - ch.Bearing.Y) * scale;

            float w = ch.Size.X * scale;
            float h = ch.Size.Y * scale;
            // update VBO for each character
            float[] vertices = _quad;
            ReadOnlySpan<float> data =
            [
                xpos,     ypos + h,   0.0f, 0.0f,
                xpos,     ypos,       0.0f, 1.0f,
                xpos + w, ypos,       1.0f, 1.0f,

                xpos,     ypos + h,   0.0f, 0.0f,
                xpos + w, ypos,       1.0f, 1.0f,
                xpos + w, ypos + h,   1.0f, 0.0f,
            ];
            data.CopyTo(vertices);
            // render glyph texture over quad
            GL.BindTexture(TextureTarget.Texture2D, ch.TextureId);
            // update content of VBO memory
            GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
            GL.BufferSubData(BufferTarget.ArrayBuffer, IntPtr.Zero, sizeof(float) * vertices.Length, vertices);
            GL.BindBuffer(BufferTarget.ArrayBuffer, 0);
            // render quad
            GL.DrawArrays(PrimitiveType.Triangles, 0, 6);
            // now advance cursors for next glyph (note that advance is number of 1/64 pixels)
            x += (ch.Advance >> 6) * scale; // bitshift by 6 to get value in pixels (2^6 = 64)
        }
        GL.BindVertexArray(0);
        GL.BindTexture(TextureTarget.Texture2D, 0);
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (!_initialized)
            return;
        GlControl.Context?.MakeCurrent();
        foreach (Character ch in _characters.Values)
            GL.DeleteTexture(ch.TextureId);
        GL.DeleteVertexArray(_vao);
        GL.DeleteBuffer(_vbo);
        _shader.Dispose();
    }
}

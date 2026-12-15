using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using ContextProfile = OpenTK.Windowing.Common.ContextProfile; // (a plain "using OpenTK.Windowing.Common;" makes MouseButtonEventArgs ambiguous with WPF)
using OpenTK.Wpf;
using StbImageSharp;

namespace LearnOpenGL.IblSpecularLesson;

public partial class MainWindow : Window
{
    private readonly HashSet<Key> _keys = [];
    private readonly Camera _camera = new(new Vector3(0.0f, 0.0f, 20.0f)); // (the original starts at z = 3; see the translator note of the lesson)

    private Shader _pbrShader = null!;
    private Shader _equirectangularToCubemapShader = null!;
    private Shader _irradianceShader = null!;
    private Shader _prefilterShader = null!;
    private Shader _brdfShader = null!;
    private Shader _backgroundShader = null!;
    private GlMesh _sphere = null!;
    private GlMesh _cube = null!;
    private GlMesh _quad = null!;
    private int _hdrTexture, _envCubemap, _irradianceMap, _prefilterMap, _brdfLutTexture;
    private int _captureFbo, _captureRbo;
    private int _displayMode; // Space cycles: 0 = environment map, 1 = pre-filter map (mip 0), 2 = BRDF integration map (the debug lines that are commented out in the original)

    private const int NrRows = 7;
    private const int NrColumns = 7;
    private const float Spacing = 2.5f;

    // lights
    private static readonly Vector3[] LightPositions =
    [
        new(-10.0f, 10.0f, 10.0f),
        new(10.0f, 10.0f, 10.0f),
        new(-10.0f, -10.0f, 10.0f),
        new(10.0f, -10.0f, 10.0f),
    ];

    private static readonly Vector3[] LightColors =
    [
        new(300.0f, 300.0f, 300.0f),
        new(300.0f, 300.0f, 300.0f),
        new(300.0f, 300.0f, 300.0f),
        new(300.0f, 300.0f, 300.0f),
    ];

    private bool _initialized;
    private Vector2i _lastSize;
    private Point _captureCenter;
    private bool _ignoreNextMouseMove;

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

    private void Window_KeyDown(object sender, KeyEventArgs e)
    {
        if (e.Key == Key.Escape)
        {
            if (Mouse.Captured == GlControl)
                StopMouseCapture();
            else
                Close();
            return;
        }
        _keys.Add(e.Key);

        // The key handler only sets flags; all GL work happens in Render.
        if (e.Key == Key.Space && !e.IsRepeat) _displayMode = (_displayMode + 1) % 3;
    }

    private void Window_KeyUp(object sender, KeyEventArgs e) => _keys.Remove(e.Key);

    private void ProcessInput(TimeSpan delta)
    {
        float deltaTime = (float)delta.TotalSeconds;
        if (_keys.Contains(Key.W)) _camera.ProcessKeyboard(CameraMovement.Forward, deltaTime);
        if (_keys.Contains(Key.S)) _camera.ProcessKeyboard(CameraMovement.Backward, deltaTime);
        if (_keys.Contains(Key.A)) _camera.ProcessKeyboard(CameraMovement.Left, deltaTime);
        if (_keys.Contains(Key.D)) _camera.ProcessKeyboard(CameraMovement.Right, deltaTime);
    }

    private void GlControl_OnMouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        GlControl.Focus();
        _captureCenter = new Point(GlControl.ActualWidth / 2.0, GlControl.ActualHeight / 2.0);
        Mouse.Capture(GlControl);
        GlControl.Cursor = Cursors.None;
        _ignoreNextMouseMove = true;
        CenterCursor();
        e.Handled = true;
    }

    private void GlControl_OnMouseMove(object sender, MouseEventArgs e)
    {
        if (Mouse.Captured != GlControl)
            return;
        if (_ignoreNextMouseMove)
        {
            _ignoreNextMouseMove = false;
            return;
        }

        Point position = e.GetPosition(GlControl);
        float xoffset = (float)(position.X - _captureCenter.X);
        float yoffset = (float)(_captureCenter.Y - position.Y); // WPF Y grows downwards.
        if (xoffset == 0.0f && yoffset == 0.0f)
            return;

        _camera.ProcessMouseMovement(xoffset, yoffset);
        _ignoreNextMouseMove = true;
        CenterCursor();
    }

    private void CenterCursor()
    {
        Point screenPoint = GlControl.PointToScreen(_captureCenter);
        SetCursorPos((int)Math.Round(screenPoint.X), (int)Math.Round(screenPoint.Y));
    }

    private void GlControl_OnMouseWheel(object sender, MouseWheelEventArgs e)
    {
        if (Mouse.Captured == GlControl)
            _camera.ProcessMouseScroll(e.Delta / 120.0f);
    }

    private void StopMouseCapture()
    {
        Mouse.Capture(null);
        GlControl.Cursor = Cursors.Arrow;
        _keys.Clear();
    }

    private void GlControl_OnLostMouseCapture(object sender, MouseEventArgs e) => GlControl.Cursor = Cursors.Arrow;

    private void Window_Deactivated(object? sender, EventArgs e) => StopMouseCapture();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetCursorPos(int x, int y);

    private static TextureTarget CubeFace(int i) => (TextureTarget)((int)TextureTarget.TextureCubeMapPositiveX + i);

    /// <summary>Allocates an (empty) floating point cubemap with the usual clamp + linear parameters.</summary>
    private static int CreateFloatCubemap(int size, bool mipmapped = false)
    {
        int cubemap = GL.GenTexture();
        GL.BindTexture(TextureTarget.TextureCubeMap, cubemap);
        for (int i = 0; i < 6; i++)
        {
            // note that we store each face with 16 bit floating point values
            GL.TexImage2D(CubeFace(i), 0, PixelInternalFormat.Rgb16f, size, size, 0, PixelFormat.Rgb, PixelType.Float, IntPtr.Zero);
        }
        GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureWrapR, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMinFilter,
            (int)(mipmapped ? TextureMinFilter.LinearMipmapLinear : TextureMinFilter.Linear)); // trilinear filtering when we sample mip levels
        GL.TexParameter(TextureTarget.TextureCubeMap, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
        return cubemap;
    }

    private void Initialize()
    {
        // configure global opengl state
        GL.Enable(EnableCap.DepthTest);
        GL.DepthFunc(DepthFunction.Lequal); // set depth function to less than AND equal for skybox depth trick.
        // enable seamless cubemap sampling for lower mip levels in the pre-filter map.
        GL.Enable(EnableCap.TextureCubeMapSeamless);

        // build and compile shaders
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        string S(string name) => Path.Combine(shaderDir, name);
        _pbrShader = new Shader(S("pbr.vs"), S("pbr.fs"));
        _equirectangularToCubemapShader = new Shader(S("cubemap.vs"), S("equirectangular_to_cubemap.fs"));
        _irradianceShader = new Shader(S("cubemap.vs"), S("irradiance_convolution.fs"));
        _prefilterShader = new Shader(S("cubemap.vs"), S("prefilter.fs"));
        _brdfShader = new Shader(S("brdf.vs"), S("brdf.fs"));
        _backgroundShader = new Shader(S("background.vs"), S("background.fs"));

        _pbrShader.Use();
        _pbrShader.SetInt("irradianceMap", 0);
        _pbrShader.SetInt("prefilterMap", 1);
        _pbrShader.SetInt("brdfLUT", 2);
        _pbrShader.SetVector3("albedo", 0.5f, 0.0f, 0.0f);
        _pbrShader.SetFloat("ao", 1.0f);

        _backgroundShader.Use();
        _backgroundShader.SetInt("environmentMap", 0);

        _sphere = GlMesh.CreateSphere();
        _cube = GlMesh.CreateCube();
        _quad = GlMesh.CreateQuad();

        // pbr: setup framebuffer
        _captureFbo = GL.GenFramebuffer();
        _captureRbo = GL.GenRenderbuffer();
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _captureFbo);
        GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, _captureRbo);
        GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.DepthComponent24, 512, 512);
        GL.FramebufferRenderbuffer(FramebufferTarget.Framebuffer, FramebufferAttachment.DepthAttachment, RenderbufferTarget.Renderbuffer, _captureRbo);

        // pbr: load the HDR environment map (stb_image decodes the Radiance .hdr file into 32 bit floats)
        StbImage.stbi_set_flip_vertically_on_load(1);
        using (FileStream stream = File.OpenRead(Path.Combine(AppContext.BaseDirectory, "textures", "hdr", "newport_loft.hdr")))
        {
            ImageResultFloat image = ImageResultFloat.FromStream(stream, ColorComponents.RedGreenBlue);
            _hdrTexture = GL.GenTexture();
            GL.BindTexture(TextureTarget.Texture2D, _hdrTexture);
            GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rgb16f, image.Width, image.Height, 0,
                PixelFormat.Rgb, PixelType.Float, image.Data); // note how we specify the texture's data value to be float
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
            GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);
        }

        // pbr: setup cubemap to render to and attach to framebuffer
        _envCubemap = CreateFloatCubemap(512, mipmapped: true); // enable pre-filter mipmap sampling (combatting visible dots artifact)

        // pbr: set up projection and view matrices for capturing data onto the 6 cubemap face directions
        Matrix4 captureProjection = Matrix4.CreatePerspectiveFieldOfView(MathHelper.DegreesToRadians(90.0f), 1.0f, 0.1f, 10.0f);
        Matrix4[] captureViews =
        [
            Matrix4.LookAt(Vector3.Zero, new Vector3(1.0f, 0.0f, 0.0f), new Vector3(0.0f, -1.0f, 0.0f)),
            Matrix4.LookAt(Vector3.Zero, new Vector3(-1.0f, 0.0f, 0.0f), new Vector3(0.0f, -1.0f, 0.0f)),
            Matrix4.LookAt(Vector3.Zero, new Vector3(0.0f, 1.0f, 0.0f), new Vector3(0.0f, 0.0f, 1.0f)),
            Matrix4.LookAt(Vector3.Zero, new Vector3(0.0f, -1.0f, 0.0f), new Vector3(0.0f, 0.0f, -1.0f)),
            Matrix4.LookAt(Vector3.Zero, new Vector3(0.0f, 0.0f, 1.0f), new Vector3(0.0f, -1.0f, 0.0f)),
            Matrix4.LookAt(Vector3.Zero, new Vector3(0.0f, 0.0f, -1.0f), new Vector3(0.0f, -1.0f, 0.0f)),
        ];

        // pbr: convert HDR equirectangular environment map to cubemap equivalent
        _equirectangularToCubemapShader.Use();
        _equirectangularToCubemapShader.SetInt("equirectangularMap", 0);
        _equirectangularToCubemapShader.SetMatrix4("projection", captureProjection);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.Texture2D, _hdrTexture);

        GL.Viewport(0, 0, 512, 512); // don't forget to configure the viewport to the capture dimensions.
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _captureFbo);
        for (int i = 0; i < 6; i++)
        {
            _equirectangularToCubemapShader.SetMatrix4("view", captureViews[i]);
            GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, CubeFace(i), _envCubemap, 0);
            GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
            _cube.Draw(); // renders a 1x1 cube
        }
        // then let OpenGL generate mipmaps from the first mip face (combatting visible dots artifact)
        GL.BindTexture(TextureTarget.TextureCubeMap, _envCubemap);
        GL.GenerateMipmap(GenerateMipmapTarget.TextureCubeMap);

        // pbr: create an irradiance cubemap, and re-scale capture FBO to irradiance scale.
        _irradianceMap = CreateFloatCubemap(32);
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _captureFbo);
        GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, _captureRbo);
        GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.DepthComponent24, 32, 32);

        // pbr: solve diffuse integral by convolution to create an irradiance (cube)map.
        _irradianceShader.Use();
        _irradianceShader.SetInt("environmentMap", 0);
        _irradianceShader.SetMatrix4("projection", captureProjection);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.TextureCubeMap, _envCubemap);

        GL.Viewport(0, 0, 32, 32); // don't forget to configure the viewport to the capture dimensions.
        for (int i = 0; i < 6; i++)
        {
            _irradianceShader.SetMatrix4("view", captureViews[i]);
            GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, CubeFace(i), _irradianceMap, 0);
            GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
            _cube.Draw();
        }

        // pbr: create a pre-filter cubemap, and re-scale capture FBO to pre-filter scale.
        _prefilterMap = CreateFloatCubemap(128, mipmapped: true); // be sure to set the minification filter to mip_linear
        // generate mipmaps for the cubemap so OpenGL automatically allocates the required memory.
        GL.GenerateMipmap(GenerateMipmapTarget.TextureCubeMap);

        // pbr: run a quasi monte-carlo simulation on the environment lighting to create a prefilter (cube)map.
        _prefilterShader.Use();
        _prefilterShader.SetInt("environmentMap", 0);
        _prefilterShader.SetMatrix4("projection", captureProjection);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.TextureCubeMap, _envCubemap);

        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _captureFbo);
        const int maxMipLevels = 5;
        for (int mip = 0; mip < maxMipLevels; mip++)
        {
            // resize framebuffer according to mip-level size.
            int mipWidth = (int)(128 * Math.Pow(0.5, mip));
            int mipHeight = (int)(128 * Math.Pow(0.5, mip));
            GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, _captureRbo);
            GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.DepthComponent24, mipWidth, mipHeight);
            GL.Viewport(0, 0, mipWidth, mipHeight);

            float roughness = (float)mip / (maxMipLevels - 1);
            _prefilterShader.SetFloat("roughness", roughness);
            for (int i = 0; i < 6; i++)
            {
                _prefilterShader.SetMatrix4("view", captureViews[i]);
                GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, CubeFace(i), _prefilterMap, mip);

                GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
                _cube.Draw();
            }
        }

        // pbr: generate a 2D LUT from the BRDF equations used.
        _brdfLutTexture = GL.GenTexture();

        // pre-allocate enough memory for the LUT texture.
        GL.BindTexture(TextureTarget.Texture2D, _brdfLutTexture);
        GL.TexImage2D(TextureTarget.Texture2D, 0, PixelInternalFormat.Rg16f, 512, 512, 0, PixelFormat.Rg, PixelType.Float, IntPtr.Zero);
        // be sure to set wrapping mode to GL_CLAMP_TO_EDGE
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapS, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureWrapT, (int)TextureWrapMode.ClampToEdge);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMinFilter, (int)TextureMinFilter.Linear);
        GL.TexParameter(TextureTarget.Texture2D, TextureParameterName.TextureMagFilter, (int)TextureMagFilter.Linear);

        // then re-configure capture framebuffer object and render screen-space quad with the BRDF shader.
        GL.BindFramebuffer(FramebufferTarget.Framebuffer, _captureFbo);
        GL.BindRenderbuffer(RenderbufferTarget.Renderbuffer, _captureRbo);
        GL.RenderbufferStorage(RenderbufferTarget.Renderbuffer, RenderbufferStorage.DepthComponent24, 512, 512);
        GL.FramebufferTexture2D(FramebufferTarget.Framebuffer, FramebufferAttachment.ColorAttachment0, TextureTarget.Texture2D, _brdfLutTexture, 0);

        GL.Viewport(0, 0, 512, 512);
        _brdfShader.Use();
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);
        _quad.Draw();

        // GLWpfControl's framebuffer is NOT 0: go back to the control's own framebuffer.
        GlControl.BindScreenFramebuffer();
        _initialized = true;
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        if (GlControl.PixelSize != _lastSize)
            _lastSize = GlControl.PixelSize;
        if (_lastSize.X == 0 || _lastSize.Y == 0)
            return;

        if (!_initialized)
            Initialize();

        ProcessInput(delta);

        // then before rendering, configure the viewport to the control's framebuffer size (the capture passes changed it)
        GL.Viewport(0, 0, _lastSize.X, _lastSize.Y);
        GL.ClearColor(0.1f, 0.1f, 0.1f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit | ClearBufferMask.DepthBufferBit);

        if (_displayMode == 2)
        {
            // render the BRDF map to the screen (this runs the integration shader per pixel, as in the original's commented-out lines)
            _brdfShader.Use();
            _quad.Draw();
            return;
        }

        // the projection depends on the aspect ratio of the control, so it is uploaded every frame
        Matrix4 projection = Matrix4.CreatePerspectiveFieldOfView(
            MathHelper.DegreesToRadians(_camera.Zoom), (float)_lastSize.X / _lastSize.Y, 0.1f, 100.0f);
        Matrix4 view = _camera.GetViewMatrix();

        _pbrShader.Use();
        _pbrShader.SetMatrix4("projection", projection);
        _pbrShader.SetMatrix4("view", view);
        _pbrShader.SetVector3("camPos", _camera.Position);

        // bind pre-computed IBL data
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.TextureCubeMap, _irradianceMap);
        GL.ActiveTexture(TextureUnit.Texture1);
        GL.BindTexture(TextureTarget.TextureCubeMap, _prefilterMap);
        GL.ActiveTexture(TextureUnit.Texture2);
        GL.BindTexture(TextureTarget.Texture2D, _brdfLutTexture);

        // render rows*column number of spheres with varying metallic/roughness values scaled by rows and columns respectively
        for (int row = 0; row < NrRows; row++)
        {
            _pbrShader.SetFloat("metallic", (float)row / NrRows);
            for (int col = 0; col < NrColumns; col++)
            {
                // we clamp the roughness to 0.05 - 1.0 as perfectly smooth surfaces (roughness of 0.0) tend to look a bit off on direct lighting.
                _pbrShader.SetFloat("roughness", Math.Clamp((float)col / NrColumns, 0.05f, 1.0f));

                Matrix4 model = Matrix4.CreateTranslation(
                    (col - NrColumns / 2) * Spacing,
                    (row - NrRows / 2) * Spacing,
                    0.0f);
                _pbrShader.SetMatrix4("model", model);
                SetNormalMatrix(_pbrShader, model);
                _sphere.Draw();
            }
        }

        // render light source (simply re-render sphere at light positions)
        // this looks a bit off as we use the same shader, but it'll make their positions obvious and keeps the codeprint small.
        for (int i = 0; i < LightPositions.Length; i++)
        {
            _pbrShader.SetVector3($"lightPositions[{i}]", LightPositions[i]);
            _pbrShader.SetVector3($"lightColors[{i}]", LightColors[i]);

            // scale, then translate = order of application with row vectors
            Matrix4 model = Matrix4.CreateScale(0.5f) * Matrix4.CreateTranslation(LightPositions[i]);
            _pbrShader.SetMatrix4("model", model);
            SetNormalMatrix(_pbrShader, model);
            _sphere.Draw();
        }

        // render skybox (render as last to prevent overdraw)
        _backgroundShader.Use();
        _backgroundShader.SetMatrix4("projection", projection);
        _backgroundShader.SetMatrix4("view", view);
        GL.ActiveTexture(TextureUnit.Texture0);
        GL.BindTexture(TextureTarget.TextureCubeMap, _displayMode == 1 ? _prefilterMap : _envCubemap);
        _cube.Draw();
    }

    /// <summary>glm::transpose(glm::inverse(glm::mat3(model))) with OpenTK row vectors; uploaded with transpose = false.</summary>
    private static void SetNormalMatrix(Shader shader, Matrix4 model)
    {
        Matrix3 normalMatrix = new Matrix3(model).Inverted().Transposed();
        GL.UniformMatrix3(GL.GetUniformLocation(shader.Id, "normalMatrix"), false, ref normalMatrix);
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        StopMouseCapture();
        if (!_initialized)
            return;

        GlControl.Context?.MakeCurrent();
        _sphere.Dispose();
        _cube.Dispose();
        _quad.Dispose();
        GL.DeleteTexture(_hdrTexture);
        GL.DeleteTexture(_envCubemap);
        GL.DeleteTexture(_irradianceMap);
        GL.DeleteTexture(_prefilterMap);
        GL.DeleteTexture(_brdfLutTexture);
        GL.DeleteRenderbuffer(_captureRbo);
        GL.DeleteFramebuffer(_captureFbo);
        _pbrShader.Dispose();
        _equirectangularToCubemapShader.Dispose();
        _irradianceShader.Dispose();
        _prefilterShader.Dispose();
        _brdfShader.Dispose();
        _backgroundShader.Dispose();
    }
}

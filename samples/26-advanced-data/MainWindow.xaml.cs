using System.IO;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Input;
using LearnOpenGL.Shared;
using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using OpenTK.Windowing.Common;
using OpenTK.Wpf;

namespace LearnOpenGL.AdvancedDataLesson;

/// <summary>
/// Our own small demo (the original chapter has no sample program): a triangle whose vertex data is
/// BATCHED in one buffer (all positions, then all colors: 111122223333 instead of the interleaved 123123123123),
/// and filled with three different techniques from the chapter.
/// </summary>
public partial class MainWindow : Window
{
    private readonly float[] _positions =
    [
        -0.5f, -0.5f, 0.0f,
         0.5f, -0.5f, 0.0f,
         0.0f,  0.5f, 0.0f,
    ];

    private readonly float[] _warmColors =
    [
        1.0f, 0.5f, 0.0f,
        1.0f, 0.0f, 0.0f,
        1.0f, 1.0f, 0.0f,
    ];

    private readonly float[] _coolColors =
    [
        0.0f, 1.0f, 1.0f,
        0.0f, 0.0f, 1.0f,
        0.5f, 0.0f, 1.0f,
    ];

    private readonly float[] _primaryColors =
    [
        1.0f, 0.0f, 0.0f,
        0.0f, 1.0f, 0.0f,
        0.0f, 0.0f, 1.0f,
    ];

    private int _vao, _vbo, _stagingVbo;
    private Shader _shader = null!;
    private int _pendingMethod = 1;   // set by the keys 1/2/3, executed inside Render (GL calls are only valid there)
    private bool _initialized;
    private Vector2i _lastSize;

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
        switch (e.Key)
        {
            case Key.Escape: Close(); break;
            case Key.D1: _pendingMethod = 1; break;
            case Key.D2: _pendingMethod = 2; break;
            case Key.D3: _pendingMethod = 3; break;
        }
    }

    private void Initialize()
    {
        string shaderDir = Path.Combine(AppContext.BaseDirectory, "shaders");
        _shader = new Shader(Path.Combine(shaderDir, "advanced_data.vs"), Path.Combine(shaderDir, "advanced_data.fs"));

        _vao = GL.GenVertexArray();
        _vbo = GL.GenBuffer();
        _stagingVbo = GL.GenBuffer();

        int positionBytes = _positions.Length * sizeof(float);
        GL.BindVertexArray(_vao);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        // Reserve the memory without filling it (data = IntPtr.Zero): positions + colors.
        GL.BufferData(BufferTarget.ArrayBuffer, positionBytes + _warmColors.Length * sizeof(float), IntPtr.Zero, BufferUsageHint.DynamicDraw);

        // Batched layout: the colors start right after ALL positions; stride = size of one attribute (3 floats).
        GL.EnableVertexAttribArray(0);
        GL.VertexAttribPointer(0, 3, VertexAttribPointerType.Float, false, 3 * sizeof(float), 0);
        GL.EnableVertexAttribArray(1);
        GL.VertexAttribPointer(1, 3, VertexAttribPointerType.Float, false, 3 * sizeof(float), positionBytes);
        GL.BindVertexArray(0);

        // A second buffer that holds the "primary" colors, the source of the copy (key 3).
        GL.BindBuffer(BufferTarget.ArrayBuffer, _stagingVbo);
        GL.BufferData(BufferTarget.ArrayBuffer, _primaryColors.Length * sizeof(float), _primaryColors, BufferUsageHint.StaticDraw);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);

        FillWithBufferSubData(_warmColors);
        _initialized = true;
    }

    // Key 1: glBufferSubData: one call per attribute array, at its own offset.
    private void FillWithBufferSubData(float[] colors)
    {
        int positionBytes = _positions.Length * sizeof(float);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        GL.BufferSubData(BufferTarget.ArrayBuffer, 0, positionBytes, _positions);
        GL.BufferSubData(BufferTarget.ArrayBuffer, positionBytes, colors.Length * sizeof(float), colors);
    }

    // Key 2: glMapBuffer: get a pointer to the buffer memory, copy into it ourselves, then unmap.
    private void FillWithMapBuffer(float[] colors)
    {
        int positionBytes = _positions.Length * sizeof(float);
        GL.BindBuffer(BufferTarget.ArrayBuffer, _vbo);
        IntPtr ptr = GL.MapBuffer(BufferTarget.ArrayBuffer, BufferAccess.WriteOnly);
        if (ptr == IntPtr.Zero)
            return;
        Marshal.Copy(_positions, 0, ptr, _positions.Length);
        Marshal.Copy(colors, 0, ptr + positionBytes, colors.Length);
        if (!GL.UnmapBuffer(BufferTarget.ArrayBuffer))
        {
            // The data store became corrupt while mapped (rare): upload again the safe way.
            FillWithBufferSubData(colors);
        }
    }

    // Key 3: glCopyBufferSubData: copy the color block from the staging buffer into the color region of the VBO.
    private void CopyColorsFromStagingBuffer()
    {
        int positionBytes = _positions.Length * sizeof(float);
        GL.BindBuffer(BufferTarget.CopyReadBuffer, _stagingVbo);
        GL.BindBuffer(BufferTarget.CopyWriteBuffer, _vbo);
        GL.CopyBufferSubData(BufferTarget.CopyReadBuffer, BufferTarget.CopyWriteBuffer, 0, positionBytes, _primaryColors.Length * sizeof(float));
    }

    private void GlControl_OnRender(TimeSpan delta)
    {
        if (!_initialized)
            Initialize();

        if (_pendingMethod != 0)
        {
            switch (_pendingMethod)
            {
                case 1: FillWithBufferSubData(_warmColors); break;
                case 2: FillWithMapBuffer(_coolColors); break;
                case 3: CopyColorsFromStagingBuffer(); break;
            }
            _pendingMethod = 0;
        }

        Vector2i size = GlControl.PixelSize;
        if (size != _lastSize)
        {
            _lastSize = size;
            GL.Viewport(0, 0, size.X, size.Y);
        }

        GL.ClearColor(0.2f, 0.3f, 0.3f, 1.0f);
        GL.Clear(ClearBufferMask.ColorBufferBit);

        _shader.Use();
        GL.BindVertexArray(_vao);
        GL.DrawArrays(PrimitiveType.Triangles, 0, 3);
        GL.BindVertexArray(0);
    }

    private void Window_Closing(object? sender, System.ComponentModel.CancelEventArgs e)
    {
        if (!_initialized)
            return;

        GlControl.Context?.MakeCurrent();
        GL.DeleteVertexArray(_vao);
        GL.DeleteBuffer(_vbo);
        GL.DeleteBuffer(_stagingVbo);
        _shader.Dispose();
    }
}

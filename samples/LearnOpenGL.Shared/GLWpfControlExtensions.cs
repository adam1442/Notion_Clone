using OpenTK.Graphics.OpenGL4;
using OpenTK.Mathematics;
using OpenTK.Wpf;

namespace LearnOpenGL.Shared;

/// <summary>
/// Small helpers for GLWpfControl, written with C# 14 extension members.
/// </summary>
public static class GLWpfControlExtensions
{
    extension(GLWpfControl control)
    {
        /// <summary>Size of the control's own framebuffer in physical pixels (DPI-aware).</summary>
        public Vector2i PixelSize => new(control.FrameBufferWidth, control.FrameBufferHeight);

        /// <summary>
        /// GLWpfControl renders into its own framebuffer object, NOT framebuffer 0.
        /// After rendering into your own framebuffer, call this to "return to the screen".
        /// </summary>
        public void BindScreenFramebuffer() =>
            GL.BindFramebuffer(FramebufferTarget.Framebuffer, control.Framebuffer);
    }
}

using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Gpu;

/// <summary>
/// The two coordinate conventions that meet at the GPU boundary (lesson 39). Core rectangles are TOP-left (y grows downward); glScissor, glViewport,
/// glReadPixels and glBlitFramebuffer use BOTTOM-left. Every conversion goes through <see cref="ToBottomLeft"/> so the flip is written (and tested) once.
/// </summary>
public static class GlRect
{
    public static PixelRect ToBottomLeft(PixelRect topLeft, int targetHeight) =>
        new(topLeft.X, targetHeight - (topLeft.Y + topLeft.Height), topLeft.Width, topLeft.Height);

    public static PixelRect ToTopLeft(PixelRect bottomLeft, int targetHeight) => ToBottomLeft(bottomLeft, targetHeight);   // the flip is its own inverse
}

/// <summary>
/// What the zoom/pan display shader needs (lesson 39). Screen pixel (top-left origin, pixel CENTER) → canvas pixel: <c>(s − Offset) / Zoom</c>, the same
/// formula as <see cref="ViewTransform.ScreenToCanvas"/>. Our rule (design): from zoom 2 up the shader samples the nearest texel (you see the pixel grid,
/// like Photoshop's "Nearest Neighbor" at high zoom); below 2 it uses linear filtering so a zoomed-out canvas does not shimmer.
/// </summary>
public readonly record struct ViewUniforms(float Zoom, float OffsetX, float OffsetY, float ViewportHeight, bool Nearest)
{
    public const float NearestFromZoom = 2f;

    public static ViewUniforms From(ViewTransform view, float viewportHeight) =>
        new(view.Zoom, view.Offset.X, view.Offset.Y, viewportHeight, view.Zoom >= NearestFromZoom);

    public Vector2 ScreenToCanvas(Vector2 screenTopLeft) => (screenTopLeft - new Vector2(OffsetX, OffsetY)) / Zoom;
}

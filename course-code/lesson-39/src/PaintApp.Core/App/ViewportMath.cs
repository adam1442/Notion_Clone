using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.App;

/// <summary>
/// Zoom and pan on top of <see cref="ViewTransform"/> (screen = canvas * Zoom + Offset).
/// Zooming around a screen point P must keep the canvas point under P fixed:
///   c = (P - Offset) / Zoom        (the canvas point under the cursor)
///   Offset' = P - c * Zoom'        (so that CanvasToScreen'(c) = P)
/// </summary>
public static class ViewportMath
{
    /// <summary>Photoshop-like zoom ladder (our own list): percentages.</summary>
    public static IReadOnlyList<float> Steps { get; } = [2f, 3f, 5f, 8f, 12.5f, 16.7f, 25f, 33.3f, 50f, 66.7f, 100f, 150f, 200f, 300f, 400f, 600f, 800f, 1200f, 1600f, 3200f, 6400f];

    public static void ZoomAt(ViewTransform view, Vector2 screenPoint, float newZoom)
    {
        Vector2 canvasPoint = view.ScreenToCanvas(screenPoint);
        view.Zoom = newZoom;                       // clamps to [MinZoom, MaxZoom]
        view.Offset = screenPoint - canvasPoint * view.Zoom;
    }

    /// <summary>Wheel notches: each notch multiplies by 1.1 (negative = zoom out).</summary>
    public static void ZoomByWheel(ViewTransform view, Vector2 screenPoint, int notches) =>
        ZoomAt(view, screenPoint, view.Zoom * MathF.Pow(1.1f, notches));

    /// <summary>The next ladder step above (or below) the current zoom; the current zoom is a "step" only if it equals one within 0.5 %.</summary>
    public static float NextStep(float zoom, bool zoomIn)
    {
        float percent = zoom * 100f;
        if (zoomIn)
        {
            foreach (float s in Steps)
                if (s > percent * 1.005f) return s / 100f;
            return Steps[^1] / 100f;
        }

        for (int i = Steps.Count - 1; i >= 0; i--)
            if (Steps[i] < percent / 1.005f) return Steps[i] / 100f;
        return Steps[0] / 100f;
    }

    public static void Pan(ViewTransform view, Vector2 screenDelta) => view.Offset += screenDelta;

    /// <summary>Zoom 100 % keeping the viewport center fixed.</summary>
    public static void ActualSize(ViewTransform view, Vector2 viewport) => ZoomAt(view, viewport * 0.5f, 1f);

    public static string Label(float zoom) => zoom >= 0.1f ? $"{zoom * 100f:0}%" : $"{zoom * 100f:0.0}%";

    // ---------- lesson 25.2: "how much of the canvas can I see?" ----------

    /// <summary>A rectangle in canvas pixels (float, because the visible part rarely starts on a whole pixel).</summary>
    public readonly record struct CanvasRectF(float X, float Y, float Width, float Height)
    {
        public float Right => X + Width;
        public float Bottom => Y + Height;
        public float Area => Width <= 0f || Height <= 0f ? 0f : Width * Height;
        public bool IsEmpty => Width <= 0f || Height <= 0f;
    }

    /// <summary>
    /// The part of the canvas that is inside the viewport, in canvas pixels.
    ///   canvas corner of the viewport:  c0 = ScreenToCanvas(0,0),  c1 = ScreenToCanvas(viewport)
    ///   visible = [c0, c1] ∩ [0, W] × [0, H]
    /// </summary>
    public static CanvasRectF VisibleCanvasRect(ViewTransform view, Vector2 viewport, CanvasSize canvas)
    {
        Vector2 c0 = view.ScreenToCanvas(Vector2.Zero);
        Vector2 c1 = view.ScreenToCanvas(viewport);
        float left = MathF.Max(0f, MathF.Min(c0.X, c1.X));
        float top = MathF.Max(0f, MathF.Min(c0.Y, c1.Y));
        float right = MathF.Min(canvas.Width, MathF.Max(c0.X, c1.X));
        float bottom = MathF.Min(canvas.Height, MathF.Max(c0.Y, c1.Y));
        return right <= left || bottom <= top ? new CanvasRectF(0, 0, 0, 0) : new CanvasRectF(left, top, right - left, bottom - top);
    }

    /// <summary>Visible area / canvas area, 0..1. After "Fit" it must be 1 for ANY canvas size — the regression test of the clipped-canvas bug.</summary>
    public static float VisibleFraction(ViewTransform view, Vector2 viewport, CanvasSize canvas) =>
        canvas.IsValid ? VisibleCanvasRect(view, viewport, canvas).Area / ((float)canvas.Width * canvas.Height) : 0f;

    /// <summary>
    /// Keeps at least <paramref name="keep"/> screen pixels of the canvas inside the viewport on each axis (or the whole canvas edge, if it is smaller),
    /// so panning can go far past the edges but the document can never get lost.
    ///   w = W * Zoom,  k = min(keep, w)   →   Offset.X ∈ [k − w, viewport.X − k]   (same for Y)
    /// </summary>
    public static void ClampPan(ViewTransform view, Vector2 viewport, CanvasSize canvas, float keep = 64f)
    {
        if (!canvas.IsValid || viewport.X <= 0f || viewport.Y <= 0f) return;
        view.Offset = new Vector2(ClampAxis(view.Offset.X, canvas.Width * view.Zoom, viewport.X, keep), ClampAxis(view.Offset.Y, canvas.Height * view.Zoom, viewport.Y, keep));
    }

    private static float ClampAxis(float offset, float shown, float viewport, float keep)
    {
        float k = MathF.Min(keep, shown);
        float min = k - shown;
        float max = viewport - k;
        return max < min ? (min + max) * 0.5f : Math.Clamp(offset, min, max);
    }
}

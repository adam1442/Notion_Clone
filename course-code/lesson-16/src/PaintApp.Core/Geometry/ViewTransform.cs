using System.Numerics;

namespace PaintApp.Core.Geometry;

/// <summary>Maps between screen pixels and canvas pixels (zoom + pan).</summary>
public sealed class ViewTransform
{
    public const float MinZoom = 0.02f;
    public const float MaxZoom = 64f;

    /// <summary>Screen pixels per canvas pixel. Clamped to [MinZoom, MaxZoom].</summary>
    public float Zoom
    {
        get;
        set => field = Math.Clamp(value, MinZoom, MaxZoom);
    } = 1f;

    /// <summary>Screen position of the canvas' top-left corner.</summary>
    public Vector2 Offset { get; set; }

    /// <summary>Zooms so the whole canvas is visible, centered, with a margin.</summary>
    public void FitToViewport(Vector2 viewport, CanvasSize canvas, float margin = 24f)
    {
        if (!canvas.IsValid) return;

        var available = viewport - new Vector2(margin * 2f);
        if (available.X <= 0f || available.Y <= 0f) return; // window collapsed: keep old state

        Zoom = MathF.Min(available.X / canvas.Width, available.Y / canvas.Height);
        var shown = new Vector2(canvas.Width, canvas.Height) * Zoom;
        Offset = (viewport - shown) * 0.5f;
    }

    public Vector2 ScreenToCanvas(Vector2 screen) => (screen - Offset) / Zoom;

    public Vector2 CanvasToScreen(Vector2 canvas) => canvas * Zoom + Offset;
}

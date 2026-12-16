using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Infinite;

/// <summary>
/// Lesson 36: which part of the infinite plane the screen shows.
///   screen = world × Zoom + Offset        world = (screen − Offset) / Zoom
/// <see cref="Offset"/> is the screen position of world (0, 0). Unlike <see cref="ViewTransform"/> (lesson 25b), which is fitted to a canvas that
/// has edges, a camera has no canvas to fit: it can only pan, zoom about a point, centre on a point, or frame a rectangle.
/// </summary>
public sealed class Camera
{
    public const float MinZoom = 1f / 64f;
    public const float MaxZoom = 64f;

    public float Zoom
    {
        get;
        set => field = float.IsFinite(value) ? Math.Clamp(value, MinZoom, MaxZoom) : field;
    } = 1f;

    public Vector2 Offset { get; set; }

    public Vector2 ScreenToWorld(Vector2 screen) => (screen - Offset) / Zoom;

    public Vector2 WorldToScreen(Vector2 world) => world * Zoom + Offset;

    /// <summary>Moves the picture by a screen-space delta (dragging with the hand).</summary>
    public void Pan(Vector2 screenDelta) => Offset += screenDelta;

    /// <summary>Multiplies the zoom by <paramref name="factor"/> and keeps the world point under <paramref name="screenPoint"/> where it is.</summary>
    public void ZoomAt(Vector2 screenPoint, float factor)
    {
        Vector2 anchor = ScreenToWorld(screenPoint);
        Zoom *= factor;                                   // clamped by the setter, so use the zoom we really got
        Offset = screenPoint - anchor * Zoom;
    }

    public void CenterOn(Vector2 world, Vector2 viewport) => Offset = viewport * 0.5f - world * Zoom;

    /// <summary>Zoom and position so that <paramref name="world"/> fills the viewport (minus a margin). An empty rectangle changes nothing.</summary>
    public void Frame(PixelRect world, Vector2 viewport, float margin = 24f)
    {
        if (world.IsEmpty) return;
        Vector2 available = viewport - new Vector2(margin * 2f);
        if (available.X <= 0f || available.Y <= 0f) return;
        Zoom = MathF.Min(available.X / world.Width, available.Y / world.Height);
        CenterOn(new Vector2(world.X + world.Width * 0.5f, world.Y + world.Height * 0.5f), viewport);
    }

    /// <summary>The whole pixels at least partly visible in a viewport of the given size, clipped to <see cref="InfiniteSurface.Limits"/>.</summary>
    public PixelRect VisibleWorldRect(Vector2 viewport)
    {
        Vector2 a = ScreenToWorld(Vector2.Zero);
        Vector2 b = ScreenToWorld(viewport);
        float limit = InfiniteSurface.MaxCoordinate;
        PixelRect rect = PixelRect.FromBounds(
            Math.Clamp(MathF.Min(a.X, b.X), -limit, limit), Math.Clamp(MathF.Min(a.Y, b.Y), -limit, limit),
            Math.Clamp(MathF.Max(a.X, b.X), -limit, limit), Math.Clamp(MathF.Max(a.Y, b.Y), -limit, limit));
        return rect.Intersect(InfiniteSurface.Limits);
    }
}

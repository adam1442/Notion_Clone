using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Brushes;

/// <summary>
/// One stamp of the brush. Diameter is the length of the major axis; Roundness (0..1) is minor/major;
/// Angle is in radians, clockwise on screen. Color is straight RGB 0..1 (null = use the brush color).
/// </summary>
public readonly record struct Dab(
    Vector2 Position,
    float Diameter,
    float Flow = 1f,
    float Angle = 0f,
    float Roundness = 1f,
    bool FlipX = false,
    bool FlipY = false,
    Vector3? Color = null)
{
    /// <summary>Pixels this dab can touch (1 px margin for the anti-aliased edge). The circle around the major axis always contains the tip.</summary>
    public PixelRect Bounds
    {
        get
        {
            float radius = Diameter * 0.5f;
            return PixelRect
                .FromBounds(Position.X - radius, Position.Y - radius, Position.X + radius, Position.Y + radius)
                .Inflate(1);
        }
    }
}

/// <summary>Dabs produced together, with the (immutable-by-convention) brush that made them.</summary>
public sealed record DabBatch(BrushSettings Brush, IReadOnlyList<Dab> Dabs);

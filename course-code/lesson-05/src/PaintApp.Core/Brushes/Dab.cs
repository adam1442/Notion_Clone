using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Brushes;

/// <summary>One stamp of the brush: position, diameter and how much paint it deposits (0..1).</summary>
public readonly record struct Dab(Vector2 Position, float Diameter, float Flow = 1f)
{
    /// <summary>Pixels this dab can touch (1 px margin for the anti-aliased edge).</summary>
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

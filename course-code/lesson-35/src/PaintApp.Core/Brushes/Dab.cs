using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Brushes;

/// <summary>
/// One stamp of the brush. Diameter is the length of the major axis; Roundness (0..1) is minor/major;
/// Angle is in radians, clockwise on screen. Color is straight RGB 0..1 (null = use the brush color).
/// Opacity (0..1) is this dab's ceiling for the pixels it owns (see AlphaMath.OwnerCoverage); 1 = no ceiling.
/// TextureDepth (0..1) is how strongly the brush texture modulates this dab; 0 = no texture.
/// DualSeed (0..1, k / 2^24) selects this dab's dual-brush lattice; negative = no dual brush.
/// NoiseSeed (0..1, k / 2^24) selects this dab's grain pattern (Noise parameter); negative = no noise.
/// </summary>
public readonly record struct Dab(
    Vector2 Position,
    float Diameter,
    float Flow = 1f,
    float Angle = 0f,
    float Roundness = 1f,
    bool FlipX = false,
    bool FlipY = false,
    Vector3? Color = null,
    float Opacity = 1f,
    float TextureDepth = 0f,
    float DualSeed = -1f,
    float NoiseSeed = -1f)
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

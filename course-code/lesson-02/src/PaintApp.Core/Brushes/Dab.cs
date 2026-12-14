using System.Numerics;

namespace PaintApp.Core.Brushes;

/// <summary>One stamp of the brush at a canvas position.</summary>
public readonly record struct Dab(Vector2 Position, float Diameter);

/// <summary>Dabs produced together, with the (immutable-by-convention) brush that made them.</summary>
public sealed record DabBatch(BrushSettings Brush, IReadOnlyList<Dab> Dabs);

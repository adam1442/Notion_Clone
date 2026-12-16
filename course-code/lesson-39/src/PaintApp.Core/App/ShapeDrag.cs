using System.Numerics;
using PaintApp.Core.Vector;

namespace PaintApp.Core.App;

public enum ShapeKind
{
    Rectangle,
    RoundedRectangle,
    Ellipse,
    Polygon,
    Star,
    Line,
}

/// <param name="Sides">Polygon sides, 3..64.</param>
/// <param name="StarPoints">Star points, 3..64.</param>
/// <param name="InnerRatio">Star inner radius / outer radius, 0.1..0.95.</param>
/// <param name="CornerRadius">Rounded rectangle corner radius in canvas pixels (clamped to half of the shorter side).</param>
public sealed record ShapeOptions(int Sides = 5, int StarPoints = 5, float InnerRatio = 0.5f, float CornerRadius = 16f);

public readonly record struct DragBox(float X, float Y, float Width, float Height)
{
    public Vector2 Center => new(X + Width * 0.5f, Y + Height * 0.5f);

    public bool IsDegenerate => Width < 1f || Height < 1f;
}

/// <summary>
/// Turns "mouse down at A, now at B" into a shape, with the modifier rules of the toolbar:
///   Shift = keep proportions (square / circle; for a line: snap the angle to 45° steps)
///   Alt   = A is the center instead of a corner
/// Polygon and Star are always drawn from the center: radius = |B − A|.
/// </summary>
public static class ShapeDrag
{
    public static DragBox Box(Vector2 start, Vector2 current, bool square, bool fromCenter)
    {
        Vector2 d = current - start;
        if (square)
        {
            float side = MathF.Max(MathF.Abs(d.X), MathF.Abs(d.Y));
            d = new Vector2(d.X < 0 ? -side : side, d.Y < 0 ? -side : side);
        }

        if (fromCenter)
            return new DragBox(start.X - MathF.Abs(d.X), start.Y - MathF.Abs(d.Y), MathF.Abs(d.X) * 2f, MathF.Abs(d.Y) * 2f);

        Vector2 end = start + d;
        return new DragBox(MathF.Min(start.X, end.X), MathF.Min(start.Y, end.Y), MathF.Abs(d.X), MathF.Abs(d.Y));
    }

    /// <summary>Rotates B around A to the nearest multiple of <paramref name="stepDegrees"/>, keeping the distance.</summary>
    public static Vector2 SnapAngle(Vector2 start, Vector2 current, float stepDegrees = 45f)
    {
        Vector2 d = current - start;
        float length = d.Length();
        if (length < 1e-6f) return current;
        float step = stepDegrees * MathF.PI / 180f;
        float angle = MathF.Round(MathF.Atan2(d.Y, d.X) / step) * step;
        return start + new Vector2(MathF.Cos(angle), MathF.Sin(angle)) * length;
    }

    /// <summary>The path, or null when the drag is too small to see (under 1 px).</summary>
    public static VectorPath? Build(ShapeKind kind, Vector2 start, Vector2 current, ShapeOptions options, bool shift, bool alt)
    {
        switch (kind)
        {
            case ShapeKind.Line:
                Vector2 end = shift ? SnapAngle(start, current) : current;
                return Vector2.Distance(start, end) < 1f ? null : ShapeFactory.Line(start.X, start.Y, end.X, end.Y);

            case ShapeKind.Polygon:
            case ShapeKind.Star:
                float radius = Vector2.Distance(start, current);
                if (radius < 1f) return null;
                return kind == ShapeKind.Polygon
                    ? ShapeFactory.RegularPolygon(start.X, start.Y, radius, Math.Clamp(options.Sides, 3, 64))
                    : ShapeFactory.Star(start.X, start.Y, radius, radius * Math.Clamp(options.InnerRatio, 0.1f, 0.95f), Math.Clamp(options.StarPoints, 3, 64));
        }

        DragBox box = Box(start, current, shift, alt);
        if (box.IsDegenerate) return null;
        return kind switch
        {
            ShapeKind.Rectangle => ShapeFactory.Rectangle(box.X, box.Y, box.Width, box.Height),
            ShapeKind.RoundedRectangle => RoundedRectangle(box, options.CornerRadius),
            ShapeKind.Ellipse => ShapeFactory.Ellipse(box.Center.X, box.Center.Y, box.Width * 0.5f, box.Height * 0.5f),
            _ => throw new ArgumentOutOfRangeException(nameof(kind)),
        };
    }

    private static VectorPath RoundedRectangle(DragBox box, float radius)
    {
        float r = Math.Clamp(radius, 0f, MathF.Min(box.Width, box.Height) * 0.5f);
        return ShapeFactory.RoundedRectangle(box.X, box.Y, box.Width, box.Height, r, r);
    }
}

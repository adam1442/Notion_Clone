namespace PaintApp.Core.Vector;

/// <summary>
/// Builds the standard shapes as <see cref="VectorPath"/>s in local coordinates. A new kind of shape is just another function that returns a path;
/// the renderer, hit-testing and undo never learn what "star" or "ellipse" means.
/// </summary>
public static class ShapeFactory
{
    /// <summary>
    /// Control-point distance of the cubic that approximates a quarter circle: 4/3 · tan(π/8) = 4/3 · (√2 − 1) ≈ 0.5522847498.
    /// The curve then deviates from the circle by at most about 0.027 % of the radius (a larger distance is not needed for pixels).
    /// </summary>
    public const float Kappa = 0.5522847498f;

    public static VectorPath Rectangle(float x, float y, float width, float height)
    {
        Positive(width, height);
        return new PathBuilder()
            .MoveTo(x, y).LineTo(x + width, y).LineTo(x + width, y + height).LineTo(x, y + height).Close()
            .Build();
    }

    /// <summary>Rectangle with elliptical corners. Radii are clamped to half the width/height, so any value is safe.</summary>
    public static VectorPath RoundedRectangle(float x, float y, float width, float height, float radiusX, float radiusY)
    {
        Positive(width, height);
        if (!float.IsFinite(radiusX) || !float.IsFinite(radiusY)) throw new ArgumentOutOfRangeException(nameof(radiusX), "Radii must be finite.");
        float rx = Math.Clamp(radiusX, 0f, width / 2f), ry = Math.Clamp(radiusY, 0f, height / 2f);
        if (rx == 0f || ry == 0f) return Rectangle(x, y, width, height);

        float kx = rx * Kappa, ky = ry * Kappa;
        float r = x + width, b = y + height;
        return new PathBuilder()
            .MoveTo(x + rx, y)
            .LineTo(r - rx, y).CubicTo(r - rx + kx, y, r, y + ry - ky, r, y + ry)
            .LineTo(r, b - ry).CubicTo(r, b - ry + ky, r - rx + kx, b, r - rx, b)
            .LineTo(x + rx, b).CubicTo(x + rx - kx, b, x, b - ry + ky, x, b - ry)
            .LineTo(x, y + ry).CubicTo(x, y + ry - ky, x + rx - kx, y, x + rx, y)
            .Close()
            .Build();
    }

    public static VectorPath Ellipse(float centerX, float centerY, float radiusX, float radiusY)
    {
        Positive(radiusX, radiusY);
        float kx = radiusX * Kappa, ky = radiusY * Kappa;
        float l = centerX - radiusX, r = centerX + radiusX, t = centerY - radiusY, b = centerY + radiusY;
        return new PathBuilder()
            .MoveTo(r, centerY)
            .CubicTo(r, centerY + ky, centerX + kx, b, centerX, b)
            .CubicTo(centerX - kx, b, l, centerY + ky, l, centerY)
            .CubicTo(l, centerY - ky, centerX - kx, t, centerX, t)
            .CubicTo(centerX + kx, t, r, centerY - ky, r, centerY)
            .Close()
            .Build();
    }

    /// <summary>Regular polygon; the first vertex is at the top (angle −90°) before <paramref name="rotationDegrees"/> (clockwise on screen, y down).</summary>
    public static VectorPath RegularPolygon(float centerX, float centerY, float radius, int sides, float rotationDegrees = 0f)
    {
        if (sides < 3 || sides > 1024) throw new ArgumentOutOfRangeException(nameof(sides), "A polygon needs 3 to 1024 sides.");
        Positive(radius, radius);
        return Star(centerX, centerY, radius, radius, sides, rotationDegrees, skipInner: true);
    }

    /// <summary>Star with <paramref name="points"/> tips; the inner vertices lie on <paramref name="innerRadius"/> halfway between two tips.</summary>
    public static VectorPath Star(float centerX, float centerY, float outerRadius, float innerRadius, int points, float rotationDegrees = 0f) =>
        Star(centerX, centerY, outerRadius, innerRadius, points, rotationDegrees, skipInner: false);

    private static VectorPath Star(float cx, float cy, float outer, float inner, int n, float rotationDegrees, bool skipInner)
    {
        if (n < 3 || n > 1024) throw new ArgumentOutOfRangeException(nameof(n), "A star needs 3 to 1024 points.");
        Positive(outer, inner);
        if (!float.IsFinite(rotationDegrees)) throw new ArgumentOutOfRangeException(nameof(rotationDegrees), "The angle must be finite.");

        var builder = new PathBuilder();
        float start = (rotationDegrees - 90f) * MathF.PI / 180f;
        int count = skipInner ? n : 2 * n;
        for (int i = 0; i < count; i++)
        {
            float angle = start + 2f * MathF.PI * i / count;
            float radius = skipInner || i % 2 == 0 ? outer : inner;
            float x = cx + radius * MathF.Cos(angle), y = cy + radius * MathF.Sin(angle);
            if (i == 0) builder.MoveTo(x, y);
            else builder.LineTo(x, y);
        }
        return builder.Close().Build();
    }

    /// <summary>An open one-segment path. Only its stroke is visible (a fill has no area).</summary>
    public static VectorPath Line(float x1, float y1, float x2, float y2) => new PathBuilder().MoveTo(x1, y1).LineTo(x2, y2).Build();

    private static void Positive(float a, float b)
    {
        if (!float.IsFinite(a) || !float.IsFinite(b) || a <= 0f || b <= 0f)
            throw new ArgumentOutOfRangeException(nameof(a), "Sizes and radii must be finite and greater than zero.");
    }
}

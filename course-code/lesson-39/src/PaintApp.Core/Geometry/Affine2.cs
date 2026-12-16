namespace PaintApp.Core.Geometry;

/// <summary>
/// 2D affine transform (our design, SVG-style matrix(a b c d e f), column vectors, y axis pointing DOWN like the canvas):
///   x' = A·x + C·y + E
///   y' = B·x + D·y + F
/// Stored as doubles: a transform is built once per gesture, so precision matters more than size, and the inverse of a
/// rotation composed with a scale keeps ~1e-15 error instead of ~1e-7.
/// Positive angles turn CLOCKWISE on screen (because y points down), the same convention as <c>TipShape.Angle</c>.
/// </summary>
public readonly record struct Affine2(double A, double B, double C, double D, double E, double F)
{
    public static Affine2 Identity => new(1, 0, 0, 1, 0, 0);

    public double Determinant => A * D - B * C;

    public bool IsFinite =>
        double.IsFinite(A) && double.IsFinite(B) && double.IsFinite(C) && double.IsFinite(D) && double.IsFinite(E) && double.IsFinite(F);

    public bool IsIdentity => this == Identity;

    public static Affine2 Translation(double dx, double dy) => new(1, 0, 0, 1, dx, dy);

    /// <summary>Scale around the point (cx, cy), which stays fixed. Negative factors flip.</summary>
    public static Affine2 Scale(double sx, double sy, double cx = 0, double cy = 0) =>
        new(sx, 0, 0, sy, cx - sx * cx, cy - sy * cy);

    /// <summary>Rotation by <paramref name="degrees"/> (clockwise on screen) around (cx, cy), which stays fixed.</summary>
    public static Affine2 Rotation(double degrees, double cx = 0, double cy = 0)
    {
        double radians = degrees * Math.PI / 180.0;
        double cos = Math.Cos(radians), sin = Math.Sin(radians);
        return new(cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy);
    }

    /// <summary>Shear: x moves by tan(degreesX)·(y−cy), y moves by tan(degreesY)·(x−cx). The point (cx, cy) stays fixed.</summary>
    public static Affine2 Skew(double degreesX, double degreesY, double cx = 0, double cy = 0)
    {
        double tx = Math.Tan(degreesX * Math.PI / 180.0);
        double ty = Math.Tan(degreesY * Math.PI / 180.0);
        return new(1, ty, tx, 1, -tx * cy, -ty * cx);
    }

    /// <summary>
    /// The canonical order for an interactive "free transform": scale around the pivot, THEN rotate around the pivot,
    /// THEN translate. UI sliders are independent of each other because the order is fixed here, not by the gesture order.
    /// </summary>
    public static Affine2 Compose(double pivotX, double pivotY, double scaleX, double scaleY, double degrees, double moveX, double moveY) =>
        Scale(scaleX, scaleY, pivotX, pivotY).Then(Rotation(degrees, pivotX, pivotY)).Then(Translation(moveX, moveY));

    /// <summary>Applies this transform first and <paramref name="next"/> second (matrix product next · this).</summary>
    public Affine2 Then(Affine2 next) => new(
        next.A * A + next.C * B,
        next.B * A + next.D * B,
        next.A * C + next.C * D,
        next.B * C + next.D * D,
        next.A * E + next.C * F + next.E,
        next.B * E + next.D * F + next.F);

    public (double X, double Y) Apply(double x, double y) => (A * x + C * y + E, B * x + D * y + F);

    /// <summary>Inverse, or false when the matrix collapses the plane (|det| tiny, or not finite).</summary>
    public bool TryInvert(out Affine2 inverse)
    {
        double det = Determinant;
        if (!IsFinite || !double.IsFinite(det) || Math.Abs(det) < 1e-12)
        {
            inverse = default;
            return false;
        }

        double inv = 1.0 / det;
        inverse = new Affine2(
            D * inv,
            -B * inv,
            -C * inv,
            A * inv,
            (C * F - D * E) * inv,
            (B * E - A * F) * inv);
        return true;
    }

    public Affine2 Invert() =>
        TryInvert(out Affine2 inverse) ? inverse : throw new InvalidOperationException("The transform is singular and cannot be inverted.");

    /// <summary>Axis-aligned bounds of the image of the rectangle [0,width]×[0,height] (corner coordinates, not pixel centers).</summary>
    public (double Left, double Top, double Right, double Bottom) TransformedBounds(double width, double height)
    {
        (double x0, double y0) = Apply(0, 0);
        (double x1, double y1) = Apply(width, 0);
        (double x2, double y2) = Apply(0, height);
        (double x3, double y3) = Apply(width, height);
        return (
            Math.Min(Math.Min(x0, x1), Math.Min(x2, x3)),
            Math.Min(Math.Min(y0, y1), Math.Min(y2, y3)),
            Math.Max(Math.Max(x0, x1), Math.Max(x2, x3)),
            Math.Max(Math.Max(y0, y1), Math.Max(y2, y3)));
    }
}

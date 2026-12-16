namespace PaintApp.Core.Geometry;

/// <summary>
/// Four corners in canvas coordinates, in the order of the box they came from: P0 = top-left, P1 = top-right, P2 = bottom-right,
/// P3 = bottom-left (our design). Distort and Perspective edit exactly these four points; the picture is mapped onto them with a
/// <see cref="Homography"/>. A mirrored quad (negative scale) keeps the same corner names but runs the other way around.
/// </summary>
public readonly record struct Quad((double X, double Y) P0, (double X, double Y) P1, (double X, double Y) P2, (double X, double Y) P3)
{
    public static Quad FromRect(PixelRect r) => new((r.X, r.Y), (r.Right, r.Y), (r.Right, r.Bottom), (r.X, r.Bottom));

    /// <summary>The corners of <paramref name="r"/> after an affine transform: always a parallelogram.</summary>
    public static Quad Transform(PixelRect r, Affine2 m) =>
        new(m.Apply(r.X, r.Y), m.Apply(r.Right, r.Y), m.Apply(r.Right, r.Bottom), m.Apply(r.X, r.Bottom));

    public (double X, double Y) this[int index] => index switch
    {
        0 => P0,
        1 => P1,
        2 => P2,
        3 => P3,
        _ => throw new ArgumentOutOfRangeException(nameof(index)),
    };

    public Quad With(int index, (double X, double Y) p) => index switch
    {
        0 => this with { P0 = p },
        1 => this with { P1 = p },
        2 => this with { P2 = p },
        3 => this with { P3 = p },
        _ => throw new ArgumentOutOfRangeException(nameof(index)),
    };

    public Quad Offset(double dx, double dy) =>
        new((P0.X + dx, P0.Y + dy), (P1.X + dx, P1.Y + dy), (P2.X + dx, P2.Y + dy), (P3.X + dx, P3.Y + dy));

    public Quad Map(Func<(double X, double Y), (double X, double Y)> f) => new(f(P0), f(P1), f(P2), f(P3));

    public (double X, double Y) Centroid => ((P0.X + P1.X + P2.X + P3.X) / 4.0, (P0.Y + P1.Y + P2.Y + P3.Y) / 4.0);

    public bool IsFinite
    {
        get
        {
            for (int i = 0; i < 4; i++)
            {
                (double x, double y) = this[i];
                if (!double.IsFinite(x) || !double.IsFinite(y) || Math.Abs(x) > 1e7 || Math.Abs(y) > 1e7) return false;
            }

            return true;
        }
    }

    /// <summary>Twice the signed area of the triangle made by the corner <paramref name="i"/> and its two neighbors (the turn at that corner).</summary>
    private double Turn(int i)
    {
        (double ax, double ay) = this[i];
        (double bx, double by) = this[(i + 1) % 4];
        (double cx, double cy) = this[(i + 2) % 4];
        return (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    }

    /// <summary>
    /// All four turns have the same sign and none is (nearly) zero: no reflex corner, no bow-tie, no three collinear corners.
    /// Only such a quad has a homography without a pole inside the box.
    /// </summary>
    public bool IsStrictlyConvex(double minTurn = 1e-6)
    {
        if (!IsFinite) return false;
        double t0 = Turn(0), t1 = Turn(1), t2 = Turn(2), t3 = Turn(3);
        bool positive = t0 > minTurn && t1 > minTurn && t2 > minTurn && t3 > minTurn;
        bool negative = t0 < -minTurn && t1 < -minTurn && t2 < -minTurn && t3 < -minTurn;
        return positive || negative;
    }

    /// <summary>Inside or on the border of a convex quad (either orientation).</summary>
    public bool Contains(double x, double y)
    {
        bool anyPositive = false, anyNegative = false;
        for (int i = 0; i < 4; i++)
        {
            (double ax, double ay) = this[i];
            (double bx, double by) = this[(i + 1) % 4];
            double cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
            if (cross > 1e-9) anyPositive = true;
            else if (cross < -1e-9) anyNegative = true;
        }

        return !(anyPositive && anyNegative);
    }

    public (double Left, double Top, double Right, double Bottom) Bounds()
    {
        double l = double.MaxValue, t = double.MaxValue, r = double.MinValue, b = double.MinValue;
        for (int i = 0; i < 4; i++)
        {
            (double x, double y) = this[i];
            l = Math.Min(l, x); r = Math.Max(r, x); t = Math.Min(t, y); b = Math.Max(b, y);
        }

        return (l, t, r, b);
    }

    /// <summary>The diagonals bisect each other. Only then is the picture mapped by an affine transform (no vanishing point).</summary>
    public bool IsParallelogram(double tolerance = 0.01) =>
        Math.Abs(P0.X + P2.X - P1.X - P3.X) <= tolerance && Math.Abs(P0.Y + P2.Y - P1.Y - P3.Y) <= tolerance;

    /// <summary>
    /// The affine matrix that maps <paramref name="box"/> onto this quad (TL→P0, TR→P1, BL→P3). False when the quad is not a
    /// parallelogram or the box is empty — the fourth corner would not land where the quad says.
    /// </summary>
    public bool TryToAffine(PixelRect box, out Affine2 matrix)
    {
        matrix = Affine2.Identity;
        if (box.IsEmpty || !IsParallelogram()) return false;

        double a = (P1.X - P0.X) / box.Width, b = (P1.Y - P0.Y) / box.Width;
        double c = (P3.X - P0.X) / box.Height, d = (P3.Y - P0.Y) / box.Height;
        matrix = new Affine2(a, b, c, d, P0.X - a * box.X - c * box.Y, P0.Y - b * box.X - d * box.Y);
        return matrix.IsFinite;
    }
}

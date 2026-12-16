namespace PaintApp.Core.Geometry;

/// <summary>
/// A 3×3 projective transform (our design; the standard "homography" of computer graphics), row-major, column vectors, y DOWN:
///   w  = M20·x + M21·y + M22
///   x' = (M00·x + M01·y + M02) / w
///   y' = (M10·x + M11·y + M12) / w
/// With M20 = M21 = 0 and M22 = 1 it is exactly an <see cref="Affine2"/>. Parallel lines stay parallel only in that case; in general
/// straight lines stay straight but parallel ones may meet at a vanishing point — which is what "Perspective" means.
/// A point with w ≤ 0 lies on or BEHIND the horizon line: it has no image in front of the camera, so <see cref="TryApply"/> refuses it
/// (otherwise a resampler would paint a mirrored ghost of the picture on the far side of the horizon).
/// </summary>
public readonly record struct Homography(
    double M00, double M01, double M02,
    double M10, double M11, double M12,
    double M20, double M21, double M22)
{
    /// <summary>Smallest w that still counts as "in front".</summary>
    public const double MinW = 1e-9;

    public static Homography Identity => new(1, 0, 0, 0, 1, 0, 0, 0, 1);

    public static Homography FromAffine(Affine2 a) => new(a.A, a.C, a.E, a.B, a.D, a.F, 0, 0, 1);

    public bool IsIdentity => this == Identity;

    public bool IsFinite =>
        double.IsFinite(M00) && double.IsFinite(M01) && double.IsFinite(M02) &&
        double.IsFinite(M10) && double.IsFinite(M11) && double.IsFinite(M12) &&
        double.IsFinite(M20) && double.IsFinite(M21) && double.IsFinite(M22);

    public double W(double x, double y) => M20 * x + M21 * y + M22;

    /// <summary>False (and zeros) when the point is on or behind the horizon.</summary>
    public bool TryApply(double x, double y, out double resultX, out double resultY)
    {
        double w = W(x, y);
        if (!(w > MinW))
        {
            resultX = resultY = 0;
            return false;
        }

        resultX = (M00 * x + M01 * y + M02) / w;
        resultY = (M10 * x + M11 * y + M12) / w;
        return true;
    }

    /// <summary>Apply, or (NaN, NaN) behind the horizon.</summary>
    public (double X, double Y) Apply(double x, double y) =>
        TryApply(x, y, out double rx, out double ry) ? (rx, ry) : (double.NaN, double.NaN);

    /// <summary>Do this first, then <paramref name="next"/> (matrix product next · this).</summary>
    public Homography Then(Homography next) => new(
        next.M00 * M00 + next.M01 * M10 + next.M02 * M20, next.M00 * M01 + next.M01 * M11 + next.M02 * M21, next.M00 * M02 + next.M01 * M12 + next.M02 * M22,
        next.M10 * M00 + next.M11 * M10 + next.M12 * M20, next.M10 * M01 + next.M11 * M11 + next.M12 * M21, next.M10 * M02 + next.M11 * M12 + next.M12 * M22,
        next.M20 * M00 + next.M21 * M10 + next.M22 * M20, next.M20 * M01 + next.M21 * M11 + next.M22 * M21, next.M20 * M02 + next.M21 * M12 + next.M22 * M22);

    public double Determinant =>
        M00 * (M11 * M22 - M12 * M21) - M01 * (M10 * M22 - M12 * M20) + M02 * (M10 * M21 - M11 * M20);

    /// <summary>The true inverse (adjugate / determinant). False for a singular or non-finite matrix.</summary>
    public bool TryInvert(out Homography inverse)
    {
        double det = Determinant;
        if (!IsFinite || !double.IsFinite(det) || Math.Abs(det) < 1e-14)
        {
            inverse = Identity;
            return false;
        }

        double k = 1.0 / det;
        inverse = new Homography(
            (M11 * M22 - M12 * M21) * k, (M02 * M21 - M01 * M22) * k, (M01 * M12 - M02 * M11) * k,
            (M12 * M20 - M10 * M22) * k, (M00 * M22 - M02 * M20) * k, (M02 * M10 - M00 * M12) * k,
            (M10 * M21 - M11 * M20) * k, (M01 * M20 - M00 * M21) * k, (M00 * M11 - M01 * M10) * k);
        return true;
    }

    /// <summary>
    /// The homography that maps the rectangle (0,0)–(width,height) onto <paramref name="quad"/>: TL→P0, TR→P1, BR→P2, BL→P3.
    /// Eight unknowns (M22 is fixed to 1), eight equations — two per corner — solved by Gaussian elimination with partial pivoting.
    /// False when the corners are degenerate or when any corner ends up behind the horizon (a concave or self-crossing quad).
    /// </summary>
    public static bool TryFromQuad(double width, double height, Quad quad, out Homography result)
    {
        result = Identity;
        if (!(width > 0) || !(height > 0)) return false;

        (double X, double Y)[] src = [(0, 0), (width, 0), (width, height), (0, height)];
        var m = new double[8, 9];
        for (int i = 0; i < 4; i++)
        {
            (double x, double y) = src[i];
            (double X, double Y) dst = quad[i];
            if (!double.IsFinite(dst.X) || !double.IsFinite(dst.Y)) return false;

            int r = 2 * i;
            m[r, 0] = x; m[r, 1] = y; m[r, 2] = 1; m[r, 6] = -dst.X * x; m[r, 7] = -dst.X * y; m[r, 8] = dst.X;
            m[r + 1, 3] = x; m[r + 1, 4] = y; m[r + 1, 5] = 1; m[r + 1, 6] = -dst.Y * x; m[r + 1, 7] = -dst.Y * y; m[r + 1, 8] = dst.Y;
        }

        double scale = Math.Max(width, height);
        for (int col = 0; col < 8; col++)
        {
            int pivot = col;
            for (int r = col + 1; r < 8; r++)
                if (Math.Abs(m[r, col]) > Math.Abs(m[pivot, col])) pivot = r;
            if (Math.Abs(m[pivot, col]) < 1e-12 * scale) return false;

            if (pivot != col)
            {
                for (int c = 0; c < 9; c++) (m[col, c], m[pivot, c]) = (m[pivot, c], m[col, c]);
            }

            for (int r = 0; r < 8; r++)
            {
                if (r == col) continue;
                double f = m[r, col] / m[col, col];
                if (f == 0) continue;
                for (int c = col; c < 9; c++) m[r, c] -= f * m[col, c];
            }
        }

        var h = new double[8];
        for (int i = 0; i < 8; i++) h[i] = m[i, 8] / m[i, i];
        var candidate = new Homography(h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1);
        if (!candidate.IsFinite) return false;

        foreach ((double x, double y) in src)
        {
            if (!(candidate.W(x, y) > MinW)) return false;
        }

        result = candidate;
        return true;
    }
}

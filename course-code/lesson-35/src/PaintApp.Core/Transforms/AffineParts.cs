using PaintApp.Core.Geometry;

namespace PaintApp.Core.Transforms;

/// <summary>
/// The numbers an options bar shows for a free transform (our design): scale, rotation, shear. The decomposition is
///   linear part = Rotation(r) · Shear(k) · Scale(sx, sy)   (translation is kept out of it on purpose)
/// A = sx·cos r, B = sx·sin r, C = k·cos r − sy·sin r, D = k·sin r + sy·cos r.
/// sx is never negative: a mirror image always shows up as a negative <see cref="ScaleY"/> (and a rotation that absorbs the rest).
/// </summary>
public readonly record struct AffineParts(double ScaleX, double ScaleY, double RotationDegrees, double Shear)
{
    public static AffineParts Identity => new(1, 1, 0, 0);

    /// <summary>False for a collapsed matrix (a scale of zero), which cannot be decomposed.</summary>
    public static bool TryDecompose(Affine2 m, out AffineParts parts)
    {
        double sx = Math.Sqrt(m.A * m.A + m.B * m.B);
        if (!m.IsFinite || sx < 1e-12)
        {
            parts = default;
            return false;
        }

        double ux = m.A / sx, uy = m.B / sx;
        double k = m.C * ux + m.D * uy;
        double sy = -m.C * uy + m.D * ux;          // = det / sx, signed
        parts = new AffineParts(sx, sy, Math.Atan2(m.B, m.A) * 180.0 / Math.PI, k);
        return Math.Abs(sy) >= 1e-12;
    }

    /// <summary>Linear part only (translation 0). Combine it with a translation yourself.</summary>
    public Affine2 ToLinear()
    {
        double r = RotationDegrees * Math.PI / 180.0;
        double cos = Math.Cos(r), sin = Math.Sin(r);
        return new Affine2(ScaleX * cos, ScaleX * sin, Shear * cos - ScaleY * sin, Shear * sin + ScaleY * cos, 0, 0);
    }
}

using PaintApp.Core.Geometry;
using PaintApp.Core.Transforms;

namespace PaintApp.Core.Gpu;

/// <summary>
/// A 3×3 matrix acting on (x, y, 1): the shape a GLSL <c>mat3</c> has (lesson 40). An affine transform is the special case with bottom row (0, 0, 1); a perspective
/// transform uses the bottom row too. Lesson 41 (which comes AFTER this lesson in the course) adds <c>Homography</c> with the same layout (row-major M00..M22);
/// this type exists so the GPU lesson does not depend on a later one. Pixel convention: centers at (i + 0.5, j + 0.5), top-left origin.
/// </summary>
public readonly record struct Mat3(double M00, double M01, double M02, double M10, double M11, double M12, double M20, double M21, double M22)
{
    public static Mat3 Identity => new(1, 0, 0, 0, 1, 0, 0, 0, 1);

    public static Mat3 FromAffine(Affine2 a) => new(a.A, a.C, a.E, a.B, a.D, a.F, 0, 0, 1);

    /// <summary>This transform first, then <paramref name="next"/> (matrix product next · this), like <c>Affine2.Then</c>.</summary>
    public Mat3 Then(Mat3 n) => new(
        n.M00 * M00 + n.M01 * M10 + n.M02 * M20, n.M00 * M01 + n.M01 * M11 + n.M02 * M21, n.M00 * M02 + n.M01 * M12 + n.M02 * M22,
        n.M10 * M00 + n.M11 * M10 + n.M12 * M20, n.M10 * M01 + n.M11 * M11 + n.M12 * M21, n.M10 * M02 + n.M11 * M12 + n.M12 * M22,
        n.M20 * M00 + n.M21 * M10 + n.M22 * M20, n.M20 * M01 + n.M21 * M11 + n.M22 * M21, n.M20 * M02 + n.M21 * M12 + n.M22 * M22);

    public double Determinant =>
        M00 * (M11 * M22 - M12 * M21) - M01 * (M10 * M22 - M12 * M20) + M02 * (M10 * M21 - M11 * M20);

    /// <summary>Inverse by the adjugate. False when the matrix is singular (or not finite).</summary>
    public bool TryInvert(out Mat3 inverse)
    {
        double d = Determinant;
        if (!double.IsFinite(d) || Math.Abs(d) < 1e-12)
        {
            inverse = default;
            return false;
        }

        inverse = new Mat3(
            (M11 * M22 - M12 * M21) / d, (M02 * M21 - M01 * M22) / d, (M01 * M12 - M02 * M11) / d,
            (M12 * M20 - M10 * M22) / d, (M00 * M22 - M02 * M20) / d, (M02 * M10 - M00 * M12) / d,
            (M10 * M21 - M11 * M20) / d, (M01 * M20 - M00 * M21) / d, (M00 * M11 - M01 * M10) / d);
        return true;
    }

    /// <summary>False when the point is on or behind the horizon (w ≤ 1e-9).</summary>
    public bool TryApply(double x, double y, out double rx, out double ry)
    {
        double w = M20 * x + M21 * y + M22;
        if (!(w > 1e-9))
        {
            rx = ry = 0;
            return false;
        }

        rx = (M00 * x + M01 * y + M02) / w;
        ry = (M10 * x + M11 * y + M12) / w;
        return true;
    }
}

/// <summary>
/// Packing a <see cref="Mat3"/> for a shader (lesson 40). The shader runs per DESTINATION pixel, so it needs the INVERSE (destination → source) as a
/// GLSL <c>mat3</c>, which is stored COLUMN-major: <c>m[column * 3 + row]</c>. Mixing up row-major and column-major is the classic bug here; the test applies the array
/// with the shader's own formula in C# and compares with <see cref="Mat3.TryApply"/>.
/// </summary>
public static class GpuTransformMath
{
    public static float[] InverseMat3(Mat3 forward)
    {
        if (!forward.TryInvert(out Mat3 b)) throw new ArgumentException("The transform is singular.", nameof(forward));
        return [(float)b.M00, (float)b.M10, (float)b.M20, (float)b.M01, (float)b.M11, (float)b.M21, (float)b.M02, (float)b.M12, (float)b.M22];
    }

    /// <summary>The shader's <c>uBack * vec3(x, y, 1)</c> followed by the divide by w, in float (what the GPU does). False when w ≤ 1e-9 (behind the horizon).</summary>
    public static bool Apply(float[] columnMajor, float x, float y, out float u, out float v)
    {
        float w = columnMajor[2] * x + columnMajor[5] * y + columnMajor[8];
        if (!(w > 1e-9f))
        {
            u = v = 0f;
            return false;
        }

        u = (columnMajor[0] * x + columnMajor[3] * y + columnMajor[6]) / w;
        v = (columnMajor[1] * x + columnMajor[4] * y + columnMajor[7]) / w;
        return true;
    }
}

/// <summary>
/// A small CPU reference for ANY <see cref="Mat3"/> (lesson 40): inverse mapping, premultiplied RGBA8, outside the source = transparent, bilinear with the half-pixel
/// shift. It is the same formula as <see cref="Resampler"/> (checked against it by the affine checks), extended to a bottom row ≠ (0, 0, 1) so a perspective can be compared before lesson 41's resampler exists.
/// </summary>
public static class TransformReference
{
    public static byte[] Resample(byte[] source, int sw, int sh, Mat3 forward, bool bilinear, int dw, int dh)
    {
        if (!forward.TryInvert(out Mat3 back)) throw new ArgumentException("The transform is singular.", nameof(forward));
        var result = new byte[dw * dh * 4];
        for (int y = 0; y < dh; y++)
        {
            for (int x = 0; x < dw; x++)
            {
                if (!back.TryApply(x + 0.5, y + 0.5, out double u, out double v)) continue;
                int o = (y * dw + x) * 4;
                if (!bilinear)
                {
                    int ix = (int)Math.Floor(u), iy = (int)Math.Floor(v);
                    if ((uint)ix < (uint)sw && (uint)iy < (uint)sh) Array.Copy(source, (iy * sw + ix) * 4, result, o, 4);
                    continue;
                }

                double fu = u - 0.5, fv = v - 0.5, x0f = Math.Floor(fu), y0f = Math.Floor(fv);
                int x0 = (int)x0f, y0 = (int)y0f;
                double tx = fu - x0f, ty = fv - y0f;
                for (int c = 0; c < 4; c++)
                {
                    double sum = (1 - tx) * (1 - ty) * Fetch(source, sw, sh, x0, y0, c) + tx * (1 - ty) * Fetch(source, sw, sh, x0 + 1, y0, c)
                               + (1 - tx) * ty * Fetch(source, sw, sh, x0, y0 + 1, c) + tx * ty * Fetch(source, sw, sh, x0 + 1, y0 + 1, c);
                    result[o + c] = (byte)Math.Clamp((int)(sum + 0.5), 0, 255);
                }
            }
        }

        return result;
    }

    private static int Fetch(byte[] s, int w, int h, int x, int y, int c) => (uint)x < (uint)w && (uint)y < (uint)h ? s[(y * w + x) * 4 + c] : 0;
}

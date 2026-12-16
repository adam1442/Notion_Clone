using PaintApp.Core.Geometry;

namespace PaintApp.Core.Transforms;

/// <summary>
/// The control net of "Warp" (lesson 41, our design): 4 × 4 = 16 points of a bicubic Bézier patch, in canvas coordinates.
///   S(u, v) = Σi Σj B_i(u) · B_j(v) · P[i, j]      with the cubic Bernstein basis B0 = (1−t)³, B1 = 3t(1−t)², B2 = 3t²(1−t), B3 = t³.
/// u runs left→right and v top→bottom over the picture, both in [0, 1]. The four CORNER points lie on the surface; the twelve others
/// are handles that pull it (like the handles of a Bézier curve). Equally spaced points on a straight grid give exactly the linear
/// map, so an untouched grid changes nothing. Immutable: every edit returns a new grid, which makes undo a list of references.
/// </summary>
public sealed class WarpGrid : IEquatable<WarpGrid>
{
    public const int Size = 4;

    private readonly (double X, double Y)[] _points;   // row-major: index = j * Size + i

    private WarpGrid((double X, double Y)[] points) => _points = points;

    public (double X, double Y) this[int i, int j] => _points[j * Size + i];

    /// <summary>A flat grid over a quad: point (i, j) is the bilinear blend of the corners at (i/3, j/3). A parallelogram gives an affine grid.</summary>
    public static WarpGrid FromQuad(Quad q)
    {
        var points = new (double X, double Y)[Size * Size];
        for (int j = 0; j < Size; j++)
        {
            for (int i = 0; i < Size; i++)
            {
                double s = i / (double)(Size - 1), t = j / (double)(Size - 1);
                double topX = q.P0.X + s * (q.P1.X - q.P0.X), topY = q.P0.Y + s * (q.P1.Y - q.P0.Y);
                double botX = q.P3.X + s * (q.P2.X - q.P3.X), botY = q.P3.Y + s * (q.P2.Y - q.P3.Y);
                points[j * Size + i] = (topX + t * (botX - topX), topY + t * (botY - topY));
            }
        }

        return new WarpGrid(points);
    }

    public Quad Corners => new(this[0, 0], this[Size - 1, 0], this[Size - 1, Size - 1], this[0, Size - 1]);

    public WarpGrid With(int i, int j, (double X, double Y) p)
    {
        if ((uint)i >= Size || (uint)j >= Size) throw new ArgumentOutOfRangeException(i is >= 0 and < Size ? nameof(j) : nameof(i));
        var copy = ((double X, double Y)[])_points.Clone();
        copy[j * Size + i] = p;
        return new WarpGrid(copy);
    }

    public WarpGrid Offset(double dx, double dy)
    {
        var copy = new (double X, double Y)[_points.Length];
        for (int k = 0; k < copy.Length; k++) copy[k] = (_points[k].X + dx, _points[k].Y + dy);
        return new WarpGrid(copy);
    }

    /// <summary>Every point is where <see cref="FromQuad"/> would put it for this grid's own corners: nothing was bent.</summary>
    public bool IsFlat(double tolerance = 1e-6)
    {
        WarpGrid flat = FromQuad(Corners);
        for (int k = 0; k < _points.Length; k++)
        {
            if (Math.Abs(_points[k].X - flat._points[k].X) > tolerance || Math.Abs(_points[k].Y - flat._points[k].Y) > tolerance) return false;
        }

        return true;
    }

    public bool IsFinite => _points.All(p => double.IsFinite(p.X) && double.IsFinite(p.Y) && Math.Abs(p.X) < 1e7 && Math.Abs(p.Y) < 1e7);

    private static void Basis(double t, Span<double> b)
    {
        double s = 1 - t;
        b[0] = s * s * s;
        b[1] = 3 * t * s * s;
        b[2] = 3 * t * t * s;
        b[3] = t * t * t;
    }

    /// <summary>The point of the surface at (u, v) in [0, 1]².</summary>
    public (double X, double Y) Evaluate(double u, double v)
    {
        Span<double> bu = stackalloc double[Size], bv = stackalloc double[Size];
        Basis(u, bu);
        Basis(v, bv);
        double x = 0, y = 0;
        for (int j = 0; j < Size; j++)
        {
            for (int i = 0; i < Size; i++)
            {
                double w = bu[i] * bv[j];
                x += w * _points[j * Size + i].X;
                y += w * _points[j * Size + i].Y;
            }
        }

        return (x, y);
    }

    /// <summary>The border of the surface as a closed polyline (<paramref name="samplesPerSide"/> points per side) — the outline the window draws.</summary>
    public (double X, double Y)[] Outline(int samplesPerSide = 12)
    {
        var list = new List<(double X, double Y)>(samplesPerSide * 4);
        for (int k = 0; k < samplesPerSide; k++) list.Add(Evaluate(k / (double)samplesPerSide, 0));
        for (int k = 0; k < samplesPerSide; k++) list.Add(Evaluate(1, k / (double)samplesPerSide));
        for (int k = 0; k < samplesPerSide; k++) list.Add(Evaluate(1 - k / (double)samplesPerSide, 1));
        for (int k = 0; k < samplesPerSide; k++) list.Add(Evaluate(0, 1 - k / (double)samplesPerSide));
        return [.. list];
    }

    /// <summary>The lines of the control net (rows then columns), four points each — drawn so the user sees which handle pulls what.</summary>
    public IReadOnlyList<IReadOnlyList<(double X, double Y)>> ControlNet()
    {
        var lines = new List<IReadOnlyList<(double X, double Y)>>();
        for (int j = 0; j < Size; j++) lines.Add([this[0, j], this[1, j], this[2, j], this[3, j]]);
        for (int i = 0; i < Size; i++) lines.Add([this[i, 0], this[i, 1], this[i, 2], this[i, 3]]);
        return lines;
    }

    /// <summary>Is the point inside the outline? Even-odd rule on the sampled border, so a bent patch works too.</summary>
    public bool Contains(double x, double y)
    {
        (double X, double Y)[] poly = Outline();
        bool inside = false;
        for (int a = 0, b = poly.Length - 1; a < poly.Length; b = a++)
        {
            bool crosses = (poly[a].Y > y) != (poly[b].Y > y) &&
                           x < (poly[b].X - poly[a].X) * (y - poly[a].Y) / (poly[b].Y - poly[a].Y) + poly[a].X;
            if (crosses) inside = !inside;
        }

        return inside;
    }

    public bool Equals(WarpGrid? other) => other is not null && _points.AsSpan().SequenceEqual(other._points);

    public override bool Equals(object? obj) => obj is WarpGrid g && Equals(g);

    public override int GetHashCode()
    {
        var hash = new HashCode();
        foreach ((double x, double y) in _points) { hash.Add(x); hash.Add(y); }
        return hash.ToHashCode();
    }
}

/// <summary>
/// Forward mapping through a mesh (lesson 41, our design): the surface is cut into n × n cells, each cell into two triangles, and each
/// triangle is rasterized with BARYCENTRIC coordinates — inside a triangle the source position is a plain affine function of the
/// destination position, so no equation has to be inverted (the inverse of a bicubic patch has no closed form). Where triangles overlap
/// (a folded warp) the LATER triangle wins, which is deterministic. The outer edge is aliased: a pixel is either inside or outside.
/// </summary>
public static class MeshResampler
{
    public const int DefaultSubdivisions = 16;

    public static byte[] Resample(
        ReadOnlySpan<byte> source, int sourceWidth, int sourceHeight, int channels,
        WarpGrid grid, int subdivisions, ResampleMode mode, PixelRect destination)
    {
        if (channels is not (1 or 4)) throw new ArgumentOutOfRangeException(nameof(channels), "Only 1 (mask) or 4 (RGBA) channels are supported.");
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(sourceWidth);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(sourceHeight);
        ArgumentOutOfRangeException.ThrowIfLessThan(subdivisions, 1);
        if (source.Length != checked(sourceWidth * sourceHeight * channels))
            throw new ArgumentException("The source length does not match width, height and channels.", nameof(source));
        if (destination.IsEmpty) return [];

        int n = subdivisions;
        var px = new double[(n + 1) * (n + 1)];
        var py = new double[(n + 1) * (n + 1)];
        for (int j = 0; j <= n; j++)
        {
            for (int i = 0; i <= n; i++)
            {
                (double x, double y) = grid.Evaluate(i / (double)n, j / (double)n);
                px[j * (n + 1) + i] = x;
                py[j * (n + 1) + i] = y;
            }
        }

        var result = new byte[checked(destination.Width * destination.Height * channels)];
        for (int j = 0; j < n; j++)
        {
            for (int i = 0; i < n; i++)
            {
                int a = j * (n + 1) + i, b = a + 1, c = a + (n + 1), d = c + 1;
                double u0 = i / (double)n * sourceWidth, u1 = (i + 1) / (double)n * sourceWidth;
                double v0 = j / (double)n * sourceHeight, v1 = (j + 1) / (double)n * sourceHeight;
                Triangle(source, sourceWidth, sourceHeight, channels, mode, destination, result,
                    px[a], py[a], u0, v0, px[b], py[b], u1, v0, px[c], py[c], u0, v1);
                Triangle(source, sourceWidth, sourceHeight, channels, mode, destination, result,
                    px[b], py[b], u1, v0, px[d], py[d], u1, v1, px[c], py[c], u0, v1);
            }
        }

        return result;
    }

    private static void Triangle(
        ReadOnlySpan<byte> source, int sw, int sh, int channels, ResampleMode mode, PixelRect destination, byte[] result,
        double ax, double ay, double au, double av, double bx, double by, double bu, double bv, double cx, double cy, double cu, double cv)
    {
        double det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (!double.IsFinite(det) || Math.Abs(det) < 1e-12) return;

        // Pixel i has its center at i + 0.5, so it can only be inside when min − 0.5 ≤ i ≤ max − 0.5.
        int x0 = Math.Max(destination.X, (int)Math.Ceiling(Math.Min(ax, Math.Min(bx, cx)) - 0.5));
        int x1 = Math.Min(destination.Right - 1, (int)Math.Floor(Math.Max(ax, Math.Max(bx, cx)) - 0.5));
        int y0 = Math.Max(destination.Y, (int)Math.Ceiling(Math.Min(ay, Math.Min(by, cy)) - 0.5));
        int y1 = Math.Min(destination.Bottom - 1, (int)Math.Floor(Math.Max(ay, Math.Max(by, cy)) - 0.5));

        const double Eps = 1e-9;
        for (int y = y0; y <= y1; y++)
        {
            double qy = y + 0.5;
            for (int x = x0; x <= x1; x++)
            {
                double qx = x + 0.5;
                double l1 = ((qx - ax) * (cy - ay) - (qy - ay) * (cx - ax)) / det;
                double l2 = ((bx - ax) * (qy - ay) - (by - ay) * (qx - ax)) / det;
                double l0 = 1 - l1 - l2;
                if (l0 < -Eps || l1 < -Eps || l2 < -Eps) continue;

                int o = ((y - destination.Y) * destination.Width + (x - destination.X)) * channels;
                Span<byte> into = result.AsSpan(o, channels);
                into.Clear();                                           // a later triangle replaces an earlier one
                Resampler.SampleAt(source, sw, sh, channels, l0 * au + l1 * bu + l2 * cu, l0 * av + l1 * bv + l2 * cv, mode, into);
            }
        }
    }

    /// <summary>The integer bounds of the tessellated surface — exactly what <see cref="Resample"/> can draw — grown by one pixel, clipped.</summary>
    public static PixelRect Footprint(WarpGrid grid, int subdivisions, PixelRect clip)
    {
        double l = double.MaxValue, t = double.MaxValue, r = double.MinValue, b = double.MinValue;
        for (int j = 0; j <= subdivisions; j++)
        {
            for (int i = 0; i <= subdivisions; i++)
            {
                (double x, double y) = grid.Evaluate(i / (double)subdivisions, j / (double)subdivisions);
                if (!double.IsFinite(x + y)) return PixelRect.Empty;
                l = Math.Min(l, x); r = Math.Max(r, x); t = Math.Min(t, y); b = Math.Max(b, y);
            }
        }

        const double Limit = 1_000_000;
        PixelRect rect = PixelRect.FromBounds(
            (float)Math.Clamp(l, -Limit, Limit), (float)Math.Clamp(t, -Limit, Limit),
            (float)Math.Clamp(r, -Limit, Limit), (float)Math.Clamp(b, -Limit, Limit)).Inflate(1);
        return rect.Intersect(clip);
    }
}

/// <summary>Warp: the lifted patch pulled through a <see cref="WarpGrid"/>.</summary>
public sealed class MeshWarp(WarpGrid grid, bool isIdentity, int subdivisions = MeshResampler.DefaultSubdivisions) : IPixelWarp
{
    public WarpGrid Grid { get; } = grid;

    public bool IsIdentity { get; } = isIdentity;

    public bool CanRender(int sourceWidth, int sourceHeight) => Grid.IsFinite && sourceWidth > 0 && sourceHeight > 0;

    public PixelRect Footprint(int sourceWidth, int sourceHeight, ResampleMode mode, PixelRect clip) =>
        MeshResampler.Footprint(Grid, subdivisions, clip);

    public byte[] Resample(ReadOnlySpan<byte> source, int sourceWidth, int sourceHeight, int channels, ResampleMode mode, PixelRect destination) =>
        MeshResampler.Resample(source, sourceWidth, sourceHeight, channels, Grid, subdivisions, mode, destination);
}

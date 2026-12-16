using System.Numerics;
using PaintApp.Core.Geometry;

namespace PaintApp.Core.Vector;

public enum PathVerb : byte
{
    /// <summary>Starts a new sub-path (1 point).</summary>
    Move,

    /// <summary>Straight segment (1 point).</summary>
    Line,

    /// <summary>Cubic Bézier (3 points: two control points and the end point).</summary>
    Cubic,

    /// <summary>Closes the current sub-path with a straight segment to its start (0 points).</summary>
    Close,
}

/// <summary>A flattened sub-path in device pixels.</summary>
public readonly record struct Polyline(Vector2[] Points, bool Closed);

/// <summary>
/// Immutable path in LOCAL coordinates: a list of verbs and a flat list of points. Quadratic curves are converted to cubics by the builder,
/// so the whole engine (flattening, stroking, hit-testing) only knows three drawing verbs.
/// </summary>
public sealed class VectorPath
{
    public static VectorPath Empty { get; } = new([], []);

    private readonly PathVerb[] _verbs;
    private readonly Vector2[] _points;

    internal VectorPath(PathVerb[] verbs, Vector2[] points)
    {
        _verbs = verbs;
        _points = points;
    }

    public IReadOnlyList<PathVerb> Verbs => _verbs;

    public IReadOnlyList<Vector2> Points => _points;

    public bool IsEmpty => _verbs.Length == 0;

    /// <summary>Largest allowed number of pieces for one cubic. Protects against huge coordinates (a huge shape would otherwise allocate gigabytes).</summary>
    public const int MaxCubicSteps = 512;

    /// <summary>
    /// Number of straight pieces so that a cubic stays within <paramref name="tolerance"/> pixels of its polyline (Wang's formula, degree 3):
    /// n = ceil( sqrt( 0.75 · M / tolerance ) ),  M = max(|P0 − 2·P1 + P2|, |P1 − 2·P2 + P3|).
    /// </summary>
    public static int CubicSteps(Vector2 p0, Vector2 p1, Vector2 p2, Vector2 p3, float tolerance)
    {
        float m = MathF.Max((p0 - 2f * p1 + p2).Length(), (p1 - 2f * p2 + p3).Length());
        if (!float.IsFinite(m)) return 1;
        float n = MathF.Ceiling(MathF.Sqrt(0.75f * m / MathF.Max(tolerance, 1e-4f)));
        return Math.Clamp((int)n, 1, MaxCubicSteps);
    }

    /// <summary>The same path with every point moved by <paramref name="m"/> (used to bake a transform into the geometry).</summary>
    public VectorPath Transformed(Affine2 m)
    {
        var points = new Vector2[_points.Length];
        for (int i = 0; i < points.Length; i++) points[i] = Map(m, _points[i]);
        return new VectorPath(_verbs, points);
    }

    internal static Vector2 Map(Affine2 m, Vector2 p)
    {
        (double x, double y) = m.Apply(p.X, p.Y);
        return new Vector2((float)x, (float)y);
    }

    /// <summary>
    /// Converts the path to polylines in DEVICE pixels. <paramref name="transform"/> is applied to the control points first (a Bézier is affine-invariant),
    /// then every cubic is cut into straight pieces with <see cref="CubicSteps"/>. Consecutive equal points are dropped.
    /// Move-only sub-paths are skipped; a sub-path that has segments but collapses to one point is kept (round caps draw a dot for it).
    /// </summary>
    public List<Polyline> Flatten(Affine2 transform, float tolerance = 0.1f)
    {
        var result = new List<Polyline>();
        var current = new List<Vector2>();
        bool hasSegments = false;
        int pi = 0;

        void Finish(bool closed)
        {
            if (current.Count > 0 && hasSegments)
            {
                if (closed && current.Count > 1 && current[0] == current[^1]) current.RemoveAt(current.Count - 1);
                result.Add(new Polyline([.. current], closed));
            }
            current.Clear();
            hasSegments = false;
        }

        void Add(Vector2 p)
        {
            if (current.Count == 0 || current[^1] != p) current.Add(p);
        }

        Vector2 start = default, last = default;
        foreach (PathVerb verb in _verbs)
        {
            switch (verb)
            {
                case PathVerb.Move:
                    Finish(false);
                    start = last = Map(transform, _points[pi++]);
                    current.Add(start);
                    break;
                case PathVerb.Line:
                    last = Map(transform, _points[pi++]);
                    Add(last);
                    hasSegments = true;
                    break;
                case PathVerb.Cubic:
                    {
                        Vector2 c1 = Map(transform, _points[pi++]), c2 = Map(transform, _points[pi++]), end = Map(transform, _points[pi++]);
                        int n = CubicSteps(last, c1, c2, end, tolerance);
                        for (int i = 1; i <= n; i++) Add(i == n ? end : Cubic(last, c1, c2, end, (float)i / n));
                        last = end;
                        hasSegments = true;
                        break;
                    }
                case PathVerb.Close:
                    if (current.Count > 0) hasSegments = true;
                    Finish(true);
                    // After a close the pen is back at the start (SVG/Canvas rule): a following Line continues from there.
                    last = start;
                    current.Add(start);
                    break;
            }
        }
        Finish(false);
        return result;
    }

    public static Vector2 Cubic(Vector2 p0, Vector2 p1, Vector2 p2, Vector2 p3, float t)
    {
        float u = 1f - t;
        return u * u * u * p0 + 3f * u * u * t * p1 + 3f * u * t * t * p2 + t * t * t * p3;
    }
}

/// <summary>Fluent builder. All coordinates are local; the object's transform is applied later.</summary>
public sealed class PathBuilder
{
    private readonly List<PathVerb> _verbs = [];
    private readonly List<Vector2> _points = [];
    private Vector2 _current;
    private Vector2 _start;
    private bool _open;

    public PathBuilder MoveTo(float x, float y)
    {
        Check(x, y);
        _verbs.Add(PathVerb.Move);
        _current = _start = new Vector2(x, y);
        _points.Add(_current);
        _open = true;
        return this;
    }

    public PathBuilder LineTo(float x, float y)
    {
        Check(x, y);
        EnsureOpen();
        _verbs.Add(PathVerb.Line);
        _current = new Vector2(x, y);
        _points.Add(_current);
        return this;
    }

    public PathBuilder CubicTo(float x1, float y1, float x2, float y2, float x, float y)
    {
        Check(x1, y1);
        Check(x2, y2);
        Check(x, y);
        EnsureOpen();
        _verbs.Add(PathVerb.Cubic);
        _points.Add(new Vector2(x1, y1));
        _points.Add(new Vector2(x2, y2));
        _current = new Vector2(x, y);
        _points.Add(_current);
        return this;
    }

    /// <summary>Quadratic Bézier stored as the equal cubic: C1 = P0 + 2/3·(Q − P0), C2 = P + 2/3·(Q − P).</summary>
    public PathBuilder QuadTo(float qx, float qy, float x, float y)
    {
        Check(qx, qy);
        Check(x, y);
        EnsureOpen();
        Vector2 p0 = _current, q = new(qx, qy), p = new(x, y);
        Vector2 c1 = p0 + 2f / 3f * (q - p0), c2 = p + 2f / 3f * (q - p);
        return CubicTo(c1.X, c1.Y, c2.X, c2.Y, x, y);
    }

    public PathBuilder Close()
    {
        if (!_open) return this;
        _verbs.Add(PathVerb.Close);
        _current = _start;
        _open = false;
        return this;
    }

    public VectorPath Build() => new([.. _verbs], [.. _points]);

    private void EnsureOpen()
    {
        if (_verbs.Count == 0) throw new InvalidOperationException("A path must start with MoveTo.");
        if (!_open)
        {
            // Drawing after Close starts a new sub-path at the old start point (the same rule Flatten uses).
            _verbs.Add(PathVerb.Move);
            _points.Add(_current);
            _start = _current;
            _open = true;
        }
    }

    private static void Check(float x, float y)
    {
        if (!float.IsFinite(x) || !float.IsFinite(y)) throw new ArgumentOutOfRangeException(nameof(x), "Path coordinates must be finite numbers.");
    }
}

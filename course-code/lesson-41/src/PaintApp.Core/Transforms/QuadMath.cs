using PaintApp.Core.Geometry;

namespace PaintApp.Core.Transforms;

/// <summary>
/// The pure math of Distort and Perspective (lesson 41, OUR design — not Photoshop's internal formulas). Like
/// <see cref="FreeTransformMath"/>, every function depends only on (quad at drag start, pointer at drag start, pointer now,
/// modifiers), never on the previous move event, so one pointer position always gives one quad.
/// Corners are numbered 0 = top-left, 1 = top-right, 2 = bottom-right, 3 = bottom-left; edge i joins corner i and corner (i+1) % 4.
/// </summary>
public static class QuadMath
{
    /// <summary>The pointer's move, with Shift locking it to the dominant axis.</summary>
    public static (double Dx, double Dy) Delta((double X, double Y) from, (double X, double Y) to, bool lockAxis)
    {
        double dx = to.X - from.X, dy = to.Y - from.Y;
        if (lockAxis)
        {
            if (Math.Abs(dx) >= Math.Abs(dy)) dy = 0;
            else dx = 0;
        }

        return (dx, dy);
    }

    public static int CornerIndex(TransformHandle h) => h switch
    {
        TransformHandle.TopLeft => 0,
        TransformHandle.TopRight => 1,
        TransformHandle.BottomRight => 2,
        TransformHandle.BottomLeft => 3,
        _ => -1,
    };

    public static int EdgeIndex(TransformHandle h) => h switch
    {
        TransformHandle.Top => 0,
        TransformHandle.Right => 1,
        TransformHandle.Bottom => 2,
        TransformHandle.Left => 3,
        _ => -1,
    };

    /// <summary>Distort, corner handle: the corner follows the pointer. Shift locks the axis. Alt: the opposite corner moves the other way (symmetric).</summary>
    public static Quad MoveCorner(Quad start, int corner, (double X, double Y) from, (double X, double Y) to, TransformModifiers mods)
    {
        (double dx, double dy) = Delta(from, to, mods.HasFlag(TransformModifiers.Shift));
        Quad q = start.With(corner, (start[corner].X + dx, start[corner].Y + dy));
        if (mods.HasFlag(TransformModifiers.Alt))
        {
            int opposite = (corner + 2) % 4;
            q = q.With(opposite, (start[opposite].X - dx, start[opposite].Y - dy));
        }

        return q;
    }

    /// <summary>Distort, side handle: both ends of the edge move by the pointer's move.</summary>
    public static Quad MoveEdge(Quad start, int edge, (double X, double Y) from, (double X, double Y) to, TransformModifiers mods)
    {
        (double dx, double dy) = Delta(from, to, mods.HasFlag(TransformModifiers.Shift));
        int a = edge, b = (edge + 1) % 4;
        return start.With(a, (start[a].X + dx, start[a].Y + dy)).With(b, (start[b].X + dx, start[b].Y + dy));
    }

    /// <summary>
    /// Perspective, corner handle. The move is locked to its DOMINANT axis. A horizontal move of a corner moves the corner on the
    /// same edge (top or bottom) the opposite way by the same amount; a vertical move does the same with the corner on the same side
    /// (left or right). Starting from a rectangle this makes an isosceles trapezoid — one vanishing point, like looking along a road.
    /// </summary>
    public static Quad Perspective(Quad start, int corner, (double X, double Y) from, (double X, double Y) to)
    {
        (double dx, double dy) = Delta(from, to, lockAxis: true);
        if (dx != 0)
        {
            int partner = corner ^ 1;                       // 0↔1 (top edge), 2↔3 (bottom edge)
            return start.With(corner, (start[corner].X + dx, start[corner].Y))
                        .With(partner, (start[partner].X - dx, start[partner].Y));
        }

        int neighbor = 3 - corner;                          // 0↔3 (left side), 1↔2 (right side)
        return start.With(corner, (start[corner].X, start[corner].Y + dy))
                    .With(neighbor, (start[neighbor].X, start[neighbor].Y - dy));
    }

    public static Quad MoveAll(Quad start, (double X, double Y) from, (double X, double Y) to, TransformModifiers mods)
    {
        (double dx, double dy) = Delta(from, to, mods.HasFlag(TransformModifiers.Shift));
        return start.Offset(dx, dy);
    }

    /// <summary>All four corners turn around the centroid by the angle the pointer swept. Shift snaps that angle to 15° steps.</summary>
    public static Quad RotateAll(Quad start, (double X, double Y) from, (double X, double Y) to, TransformModifiers mods)
    {
        (double cx, double cy) = start.Centroid;
        if (Math.Abs(from.X - cx) + Math.Abs(from.Y - cy) < 1e-9 || Math.Abs(to.X - cx) + Math.Abs(to.Y - cy) < 1e-9) return start;

        double delta = FreeTransformMath.NormalizeDegrees(
            (Math.Atan2(to.Y - cy, to.X - cx) - Math.Atan2(from.Y - cy, from.X - cx)) * 180.0 / Math.PI);
        if (mods.HasFlag(TransformModifiers.Shift)) delta = Math.Round(delta / 15.0) * 15.0;

        Affine2 rotation = Affine2.Rotation(delta, cx, cy);
        return start.Map(p => rotation.Apply(p.X, p.Y));
    }

    public static double Distance((double X, double Y) a, (double X, double Y) b) => Math.Sqrt((a.X - b.X) * (a.X - b.X) + (a.Y - b.Y) * (a.Y - b.Y));

    public static double DistanceToSegment((double X, double Y) p, (double X, double Y) a, (double X, double Y) b)
    {
        double dx = b.X - a.X, dy = b.Y - a.Y;
        double len2 = dx * dx + dy * dy;
        double t = len2 < 1e-12 ? 0 : Math.Clamp(((p.X - a.X) * dx + (p.Y - a.Y) * dy) / len2, 0, 1);
        return Distance(p, (a.X + t * dx, a.Y + t * dy));
    }
}

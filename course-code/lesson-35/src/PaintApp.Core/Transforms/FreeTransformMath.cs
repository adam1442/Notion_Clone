using PaintApp.Core.Geometry;

namespace PaintApp.Core.Transforms;

[Flags]
public enum TransformModifiers
{
    None = 0,

    /// <summary>Scale: keep the aspect ratio. Rotate: snap the angle to 15°. Move: lock to the dominant axis.</summary>
    Shift = 1,

    /// <summary>Scale / skew around the pivot instead of the opposite edge.</summary>
    Alt = 2,

    /// <summary>Side handle: skew instead of scale.</summary>
    Ctrl = 4,
}

public enum TransformHandle
{
    None,
    Body,
    Rotate,
    Pivot,
    TopLeft,
    Top,
    TopRight,
    Right,
    BottomRight,
    Bottom,
    BottomLeft,
    Left,
}

/// <summary>
/// The pure math of a Photoshop-style "Free Transform" (Ctrl+T) — OUR design, not Photoshop's internal formulas.
/// Every function is a pure function of (matrix at drag start, pointer at drag start, pointer now, modifiers), never of the previous
/// move event. That is what makes a drag repeatable: the same pointer position always gives the same matrix, however many events
/// arrived in between. "Local" space = the canvas space of the box BEFORE any transform; a matrix maps local → canvas.
/// </summary>
public static class FreeTransformMath
{
    public const double MinScale = 0.001;

    /// <summary>The handle's sign pair (hx, hy) in {-1, 0, 1}: Right = (1, 0), TopLeft = (-1, -1) (y points down).</summary>
    public static (int X, int Y) Sign(TransformHandle h) => h switch
    {
        TransformHandle.TopLeft => (-1, -1),
        TransformHandle.Top => (0, -1),
        TransformHandle.TopRight => (1, -1),
        TransformHandle.Right => (1, 0),
        TransformHandle.BottomRight => (1, 1),
        TransformHandle.Bottom => (0, 1),
        TransformHandle.BottomLeft => (-1, 1),
        TransformHandle.Left => (-1, 0),
        _ => (0, 0),
    };

    public static bool IsScaleHandle(TransformHandle h) => Sign(h) != (0, 0);

    public static bool IsSideHandle(TransformHandle h)
    {
        (int x, int y) = Sign(h);
        return (x == 0) != (y == 0);
    }

    /// <summary>Position of a handle in LOCAL space.</summary>
    public static (double X, double Y) LocalHandle(PixelRect box, TransformHandle h)
    {
        (int sx, int sy) = Sign(h);
        return (box.X + box.Width / 2.0 + sx * box.Width / 2.0, box.Y + box.Height / 2.0 + sy * box.Height / 2.0);
    }

    private static double ClampScale(double k) => Math.Abs(k) < MinScale ? (k < 0 ? -MinScale : MinScale) : k;

    private static double Ratio(double q, double anchor, double handle)
    {
        double d = handle - anchor;
        return Math.Abs(d) < 1e-9 ? 1.0 : ClampScale((q - anchor) / d);
    }

    /// <summary>Scale along the box's OWN axes. A negative factor (dragging past the anchor) flips the content.</summary>
    public static Affine2 Scale(Affine2 start, PixelRect box, TransformHandle handle, (double X, double Y) pivotLocal, (double X, double Y) pointer, TransformModifiers mods)
    {
        (int hx, int hy) = Sign(handle);
        if ((hx, hy) == (0, 0) || !start.TryInvert(out Affine2 inverse)) return start;

        (double qx, double qy) = inverse.Apply(pointer.X, pointer.Y);
        (double px, double py) = LocalHandle(box, handle);
        (double ax, double ay) = mods.HasFlag(TransformModifiers.Alt) ? pivotLocal : LocalHandle(box, Opposite(handle));

        double kx = hx == 0 ? 1.0 : Ratio(qx, ax, px);
        double ky = hy == 0 ? 1.0 : Ratio(qy, ay, py);
        if (mods.HasFlag(TransformModifiers.Shift))
        {
            double k = hx == 0 ? ky : hy == 0 ? kx : Math.Abs(kx) >= Math.Abs(ky) ? kx : ky;
            kx = ky = k;
        }

        return Affine2.Scale(kx, ky, ax, ay).Then(start);
    }

    /// <summary>Shear along an edge. The opposite edge (or the pivot with Alt) stays where it is and the dragged handle follows the pointer.</summary>
    public static Affine2 Skew(Affine2 start, PixelRect box, TransformHandle handle, (double X, double Y) pivotLocal, (double X, double Y) pointer, TransformModifiers mods)
    {
        if (!IsSideHandle(handle) || !start.TryInvert(out Affine2 inverse)) return start;

        (int hx, int hy) = Sign(handle);
        (double qx, double qy) = inverse.Apply(pointer.X, pointer.Y);
        (double px, double py) = LocalHandle(box, handle);
        (double ax, double ay) = mods.HasFlag(TransformModifiers.Alt) ? pivotLocal : LocalHandle(box, Opposite(handle));

        if (hy != 0)
        {
            double d = py - ay;
            if (Math.Abs(d) < 1e-9) return start;
            double t = (qx - px) / d;
            return new Affine2(1, 0, t, 1, -t * ay, 0).Then(start);
        }
        else
        {
            double d = px - ax;
            if (Math.Abs(d) < 1e-9) return start;
            double t = (qy - py) / d;
            return new Affine2(1, t, 0, 1, 0, -t * ax).Then(start);
        }
    }

    /// <summary>Rotation around the pivot by the angle the pointer swept around it. Shift snaps the RESULTING angle to a multiple of 15°.</summary>
    public static Affine2 Rotate(Affine2 start, (double X, double Y) pivotLocal, (double X, double Y) from, (double X, double Y) to, TransformModifiers mods)
    {
        (double cx, double cy) = start.Apply(pivotLocal.X, pivotLocal.Y);
        if (Math.Abs(from.X - cx) + Math.Abs(from.Y - cy) < 1e-9 || Math.Abs(to.X - cx) + Math.Abs(to.Y - cy) < 1e-9) return start;

        double delta = (Math.Atan2(to.Y - cy, to.X - cx) - Math.Atan2(from.Y - cy, from.X - cx)) * 180.0 / Math.PI;
        delta = NormalizeDegrees(delta);
        if (mods.HasFlag(TransformModifiers.Shift))
        {
            double current = Math.Atan2(start.B, start.A) * 180.0 / Math.PI;
            delta = Math.Round((current + delta) / 15.0) * 15.0 - current;
        }

        return start.Then(Affine2.Rotation(delta, cx, cy));
    }

    public static Affine2 Move(Affine2 start, (double X, double Y) from, (double X, double Y) to, TransformModifiers mods)
    {
        double dx = to.X - from.X, dy = to.Y - from.Y;
        if (mods.HasFlag(TransformModifiers.Shift))
        {
            if (Math.Abs(dx) >= Math.Abs(dy)) dy = 0;
            else dx = 0;
        }

        return start.Then(Affine2.Translation(dx, dy));
    }

    public static TransformHandle Opposite(TransformHandle h)
    {
        (int x, int y) = Sign(h);
        return FromSign(-x, -y);
    }

    public static TransformHandle FromSign(int x, int y) => (x, y) switch
    {
        (-1, -1) => TransformHandle.TopLeft,
        (0, -1) => TransformHandle.Top,
        (1, -1) => TransformHandle.TopRight,
        (1, 0) => TransformHandle.Right,
        (1, 1) => TransformHandle.BottomRight,
        (0, 1) => TransformHandle.Bottom,
        (-1, 1) => TransformHandle.BottomLeft,
        (-1, 0) => TransformHandle.Left,
        _ => TransformHandle.None,
    };

    /// <summary>Degrees folded into (-180, 180].</summary>
    public static double NormalizeDegrees(double degrees)
    {
        double d = degrees % 360.0;
        if (d > 180.0) d -= 360.0;
        else if (d <= -180.0) d += 360.0;
        return d;
    }
}

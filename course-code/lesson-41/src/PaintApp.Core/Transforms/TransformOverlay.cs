using PaintApp.Core.Geometry;

namespace PaintApp.Core.Transforms;

/// <summary>One handle to draw: which one, and where (canvas coordinates).</summary>
public readonly record struct HandleMark(TransformHandle Handle, double X, double Y);

/// <summary>
/// Everything the window needs to DRAW a transform session, as plain numbers in canvas coordinates (our design). The window converts
/// them to screen points and strokes them; it never touches the matrix itself.
/// </summary>
/// <remarks>
/// Lesson 41 added three optional parts (old callers still compile): <c>ShowPivot</c> (false for Distort/Perspective/Warp, which have no pivot),
/// <c>Lines</c> (the control net of a warp) and <c>ControlPoints</c> (the 16 round handles of a warp).
/// </remarks>
public sealed record TransformOverlay(
    IReadOnlyList<(double X, double Y)> Quad, IReadOnlyList<HandleMark> Handles, (double X, double Y) Pivot,
    bool ShowPivot = true,
    IReadOnlyList<IReadOnlyList<(double X, double Y)>>? Lines = null,
    IReadOnlyList<(double X, double Y)>? ControlPoints = null);

public enum TransformCursor
{
    Arrow,
    Move,
    Rotate,
    Pivot,
    ResizeEastWest,
    ResizeNorthSouth,
    ResizeNorthwestSoutheast,
    ResizeNortheastSouthwest,
}

public static class TransformCursors
{
    /// <summary>
    /// The pointer shape for a handle. Resize cursors follow the box: a handle that looks "up" on a box turned by 90° must show the
    /// east-west arrow. We map the handle's DIRECTION on the canvas (the matrix applied to the handle's local sign) to the nearest of
    /// four axes (0°, 45°, 90°, 135°); screen y points down, so a direction of 45° is the north-west/south-east diagonal.
    /// </summary>
    public static TransformCursor For(TransformHandle handle, Affine2 matrix)
    {
        switch (handle)
        {
            case TransformHandle.Body: return TransformCursor.Move;
            case TransformHandle.Rotate: return TransformCursor.Rotate;
            case TransformHandle.Pivot: return TransformCursor.Pivot;
            case TransformHandle.None: return TransformCursor.Arrow;
        }

        (int sx, int sy) = FreeTransformMath.Sign(handle);
        double dx = matrix.A * sx + matrix.C * sy;
        double dy = matrix.B * sx + matrix.D * sy;
        if (Math.Abs(dx) + Math.Abs(dy) < 1e-12) return TransformCursor.Arrow;

        double degrees = Math.Atan2(dy, dx) * 180.0 / Math.PI;
        degrees = ((degrees % 180.0) + 180.0) % 180.0;                 // a line has no head or tail
        int bucket = (int)Math.Round(degrees / 45.0) % 4;              // 180° folds back onto 0°
        return bucket switch
        {
            0 => TransformCursor.ResizeEastWest,
            1 => TransformCursor.ResizeNorthwestSoutheast,
            2 => TransformCursor.ResizeNorthSouth,
            _ => TransformCursor.ResizeNortheastSouthwest,
        };
    }
}

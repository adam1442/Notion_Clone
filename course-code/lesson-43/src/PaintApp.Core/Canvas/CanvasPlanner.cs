using PaintApp.Core.Geometry;

namespace PaintApp.Core.Canvas;

/// <summary>
/// Where the old content stays when the canvas changes size. Row-major, so <c>(int)anchor % 3</c> is the column (0 left, 1 middle, 2 right)
/// and <c>(int)anchor / 3</c> is the row (0 top, 1 middle, 2 bottom). Photoshop's Canvas Size dialog has the same nine anchor squares
/// (Adobe Help "Adjust canvas size"); the arithmetic below is OUR design, Adobe does not publish it.
/// </summary>
public enum CanvasAnchor
{
    TopLeft, Top, TopRight,
    Left, Center, Right,
    BottomLeft, Bottom, BottomRight,
}

/// <summary>
/// A pure description of one canvas change. <see cref="OffsetX"/>/<see cref="OffsetY"/> = where the OLD canvas's top-left corner lands in
/// the NEW canvas. Every old coordinate (x, y) becomes (x + OffsetX, y + OffsetY); negative offsets happen when the canvas shrinks.
/// </summary>
public readonly record struct CanvasResizePlan(CanvasSize Old, CanvasSize New, int OffsetX, int OffsetY)
{
    public bool IsNoOp => Old == New && OffsetX == 0 && OffsetY == 0;

    /// <summary>True when existing content moves. Things that are not part of the surfaces (vector shapes, the mirror axis) must then be moved too.</summary>
    public bool ShiftsContent => OffsetX != 0 || OffsetY != 0;

    public PixelRect NewCanvas => new(0, 0, New.Width, New.Height);

    /// <summary>The part of the old canvas that is still inside the new one, in NEW coordinates.</summary>
    public PixelRect Kept => new PixelRect(OffsetX, OffsetY, Old.Width, Old.Height).Intersect(NewCanvas);

    /// <summary>The same part in OLD coordinates (what must be read from the old surface).</summary>
    public PixelRect KeptInOld
    {
        get
        {
            PixelRect kept = Kept;
            return kept.IsEmpty ? PixelRect.Empty : new PixelRect(kept.X - OffsetX, kept.Y - OffsetY, kept.Width, kept.Height);
        }
    }

    public PixelRect ToNew(PixelRect oldRect) => new(oldRect.X + OffsetX, oldRect.Y + OffsetY, oldRect.Width, oldRect.Height);
}

/// <summary>Builds <see cref="CanvasResizePlan"/>s. No document, no surfaces: only integer arithmetic, so it is cheap to test exhaustively.</summary>
public static class CanvasPlanner
{
    /// <summary>
    /// Largest side we allow. Design ours: 16384 is the usual texture-size limit of desktop GPUs (the GPU path of lesson 38 must be able to
    /// hold a surface as one texture); Photoshop's own limit for documents is 300 000 px per side (Adobe Help), which we do NOT claim to match.
    /// </summary>
    public const int MaxSide = 16384;

    public static bool IsAllowed(CanvasSize size) => size.Width is >= 1 and <= MaxSide && size.Height is >= 1 and <= MaxSide;

    /// <summary>Resize to <paramref name="size"/> keeping the content at the anchor. The centre uses an arithmetic shift, i.e. floor((new - old) / 2): the extra pixel of an odd difference goes to the right/bottom side.</summary>
    public static CanvasResizePlan Anchored(CanvasSize old, CanvasSize size, CanvasAnchor anchor)
    {
        int column = (int)anchor % 3;
        int row = (int)anchor / 3;
        return new CanvasResizePlan(old, size, Offset(old.Width, size.Width, column), Offset(old.Height, size.Height, row));
    }

    private static int Offset(int oldLength, int newLength, int position) => position switch
    {
        0 => 0,
        1 => (newLength - oldLength) >> 1,
        _ => newLength - oldLength,
    };

    /// <summary>
    /// GROW (never shrink) just enough for <paramref name="needed"/> (+ <paramref name="margin"/> on every side) to lie inside the canvas.
    /// Space is added only on the sides that need it; growth to the left/top gives a positive offset. Null when the result would pass <see cref="MaxSide"/>.
    /// </summary>
    public static CanvasResizePlan? ToContain(CanvasSize old, PixelRect needed, int margin = 0)
    {
        if (margin < 0) throw new ArgumentOutOfRangeException(nameof(margin));
        if (needed.IsEmpty) return new CanvasResizePlan(old, old, 0, 0);

        long left = Math.Min(0L, (long)needed.X - margin);
        long top = Math.Min(0L, (long)needed.Y - margin);
        long right = Math.Max(old.Width, (long)needed.Right + margin);
        long bottom = Math.Max(old.Height, (long)needed.Bottom + margin);
        long width = right - left;
        long height = bottom - top;
        if (width > MaxSide || height > MaxSide) return null;
        return new CanvasResizePlan(old, new CanvasSize((int)width, (int)height), (int)-left, (int)-top);
    }

    /// <summary>Make the canvas exactly <paramref name="target"/> (given in OLD coordinates, may stick out of the old canvas). Null when empty or too large.</summary>
    public static CanvasResizePlan? ToFit(CanvasSize old, PixelRect target)
    {
        if (target.IsEmpty) return null;
        var size = new CanvasSize(target.Width, target.Height);
        if (!IsAllowed(size)) return null;
        return new CanvasResizePlan(old, size, -target.X, -target.Y);
    }
}

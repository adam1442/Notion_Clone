namespace PaintApp.Core.Geometry;

/// <summary>Integer rectangle in canvas pixels (top-left origin, y down).</summary>
public readonly record struct PixelRect(int X, int Y, int Width, int Height)
{
    public static PixelRect Empty => default;

    public bool IsEmpty => Width <= 0 || Height <= 0;
    public int Right => X + Width;
    public int Bottom => Y + Height;

    public PixelRect Union(PixelRect other)
    {
        if (IsEmpty) return other;
        if (other.IsEmpty) return this;

        int left = Math.Min(X, other.X);
        int top = Math.Min(Y, other.Y);
        int right = Math.Max(Right, other.Right);
        int bottom = Math.Max(Bottom, other.Bottom);
        return new PixelRect(left, top, right - left, bottom - top);
    }

    public PixelRect Intersect(PixelRect other)
    {
        int left = Math.Max(X, other.X);
        int top = Math.Max(Y, other.Y);
        int right = Math.Min(Right, other.Right);
        int bottom = Math.Min(Bottom, other.Bottom);
        return right <= left || bottom <= top ? Empty : new PixelRect(left, top, right - left, bottom - top);
    }

    public PixelRect Inflate(int amount) =>
        IsEmpty ? this : new PixelRect(X - amount, Y - amount, Width + 2 * amount, Height + 2 * amount);

    /// <summary>Smallest integer rect that contains the float bounds.</summary>
    public static PixelRect FromBounds(float left, float top, float right, float bottom)
    {
        int x0 = (int)MathF.Floor(left);
        int y0 = (int)MathF.Floor(top);
        int x1 = (int)MathF.Ceiling(right);
        int y1 = (int)MathF.Ceiling(bottom);
        return new PixelRect(x0, y0, x1 - x0, y1 - y0);
    }
}

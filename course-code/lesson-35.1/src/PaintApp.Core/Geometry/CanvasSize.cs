namespace PaintApp.Core.Geometry;

/// <summary>Size of the document in pixels.</summary>
public readonly record struct CanvasSize(int Width, int Height)
{
    public bool IsValid => Width > 0 && Height > 0;
}

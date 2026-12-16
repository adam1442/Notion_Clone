using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes.Engine;

/// <summary>
/// Extension point 1: runs on every raw pointer sample before smoothing and interpolation
/// (Brush Pose uses it to override pressure, tilt or rotation). A parameter group opts in by implementing this interface.
/// </summary>
public interface IInputFilter
{
    bool Enabled { get; }

    StrokePoint Filter(StrokePoint point);
}

/// <summary>
/// Extension point 2: runs on the finished alpha plane of a stroke, after the opacity ceiling and before the brush opacity
/// (Wet Edges uses it). This is the CPU reference; a GPU twin must apply the same formula in the commit and preview shaders.
/// </summary>
public interface IStrokeAlphaFilter
{
    bool Enabled { get; }

    void Apply(AlphaPlane plane);

    /// <summary>
    /// Lesson 31: how many pixels around a pixel the filter looks at. A rectangle grown by this margin gives, inside the original rectangle, the SAME
    /// result as running the filter on the whole canvas — so the stroke can be finished on the dirty area only. -1 (the default) = "unknown, I need
    /// the whole plane": a filter written before lesson 31 keeps working, it is just not optimized.
    /// </summary>
    int Margin => -1;
}

/// <summary>
/// Extension point 3: asks the stroke session for extra dabs while time passes and the pointer does not move
/// (Build-up / airbrush uses it). Time comes in as a number (<see cref="StrokeSession.Tick"/>), never from a clock.
/// </summary>
public interface IHeldDabSource
{
    bool Enabled { get; }

    /// <summary>Dabs per second once the delay is over.</summary>
    float RatePerSecond { get; }

    /// <summary>Seconds the pointer must stay still before the first held dab.</summary>
    float DelaySeconds { get; }
}

/// <summary>A width x height plane of alpha values (row 0 = top), the unit of work of <see cref="IStrokeAlphaFilter"/>.</summary>
public sealed class AlphaPlane(int width, int height)
{
    public int Width { get; } = width;

    public int Height { get; } = height;

    public float[] Data { get; } = new float[width * height];

    /// <summary>Alpha at (x, y); 0 outside the plane (paint never exists beyond the canvas).</summary>
    public float At(int x, int y) => (uint)x < (uint)Width && (uint)y < (uint)Height ? Data[y * Width + x] : 0f;
}

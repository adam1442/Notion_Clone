using PaintApp.Core.Input;

namespace PaintApp.Core.App;

/// <summary>
/// Input arrives faster than the screen refreshes (a 1000 Hz mouse, a stylus with 200+ points per second, and WPF raises Mouse AND Stylus events).
/// The window only collects the points here and drains them once per rendered frame, so the brush runs once and the bitmap is written once per frame.
/// Order is never changed and no point is dropped (the stroke result is identical to feeding the points one by one).
/// </summary>
public sealed class StrokePointBuffer
{
    private readonly List<StrokePoint> _points = new(64);

    public int Count => _points.Count;

    public void Add(StrokePoint point) => _points.Add(point);

    /// <summary>Returns the collected points (oldest first) and empties the buffer. An empty array when nothing arrived.</summary>
    public StrokePoint[] Drain()
    {
        if (_points.Count == 0) return [];
        StrokePoint[] result = [.. _points];
        _points.Clear();
        return result;
    }

    public void Clear() => _points.Clear();
}

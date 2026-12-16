using System.Numerics;

namespace PaintApp.Core.Vector;

/// <summary>
/// The pen tool on the canvas (lesson 27): <see cref="PenTool"/> (the state machine of lesson 24) + the scene (<see cref="VectorSceneEditor"/>).
/// Everything the window needs and nothing WPF-specific, so it is unit-tested:
///   • the "close the path" radius is given in SCREEN pixels and converted with the zoom (8 px on screen is 2 canvas px at 400 %);
///   • Finish adds ONE object with editable anchors = one Undo step (the object, not pixels);
///   • an open path has no fill (a fill of an open line is rarely wanted); a closed one keeps the style as given.
/// </summary>
public sealed class PenCanvasController(VectorSceneEditor editor, float closeRadiusScreenPx = 8f, float dragThresholdScreenPx = 2f)
{
    private PenTool _pen = new();
    private int _counter;

    public bool IsDrawing => _pen.Current.Count > 0;

    public AnchorPath Current => _pen.Current;

    public PenResult PointerDown(Vector2 canvasPoint, float zoom)
    {
        if (!IsDrawing)
        {
            float z = MathF.Max(zoom, 0.0001f);
            _pen = new PenTool(closeRadiusScreenPx / z, dragThresholdScreenPx / z);
        }

        return _pen.PointerDown(canvasPoint);
    }

    public void PointerDrag(Vector2 canvasPoint) => _pen.PointerDrag(canvasPoint);

    public void PointerUp() => _pen.PointerUp();

    /// <summary>The path so far plus a straight rubber band to the cursor (display only).</summary>
    public VectorPath Preview(Vector2 cursor) => _pen.Preview(cursor);

    public void RemoveLastAnchor() => _pen.RemoveLast();

    public void Cancel() => _pen.Cancel();

    /// <summary>Adds the finished path to the scene as one object. Returns null (and changes nothing) with fewer than two anchors.</summary>
    public VectorObject? Finish(VectorStyle style)
    {
        AnchorPath? path = _pen.Finish();
        if (path is null) return null;
        VectorStyle used = path.Closed ? style : style with { Fill = null, Stroke = style.Stroke ?? style.Fill ?? VectorColor.Black, StrokeWidth = MathF.Max(1f, style.StrokeWidth) };
        _counter++;
        return editor.AddPenPath($"Path {_counter}", path, used);
    }
}

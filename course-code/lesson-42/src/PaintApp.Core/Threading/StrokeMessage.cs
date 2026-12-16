using PaintApp.Core.Brushes;
using PaintApp.Core.Input;
using PaintApp.Core.Layers;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Threading;

public enum StrokeMessageKind
{
    Begin,
    Points,
    Tick,
    End,
    Cancel,
}

/// <summary>
/// One request from the UI thread to the stroke worker. Immutable after creation: the UI thread keeps working on its own objects
/// (the brush is cloned before sending; the points array is never touched again by the sender).
/// <see cref="Generation"/> is the "stroke epoch": Cancel raises it, and every message of an older epoch is dropped unread.
/// </summary>
public sealed record StrokeMessage(
    StrokeMessageKind Kind,
    int Generation,
    Layer? Layer = null,
    BrushSettings? Brush = null,
    StrokePoint[]? Points = null,
    SelectionMask? Selection = null,
    ulong? Seed = null,
    float Seconds = 0f);

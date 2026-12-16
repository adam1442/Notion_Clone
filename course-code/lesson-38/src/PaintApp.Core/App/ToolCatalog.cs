namespace PaintApp.Core.App;

public enum ToolKind
{
    Move,
    Hand,
    Zoom,
    SelectRectangle,
    SelectEllipse,
    SelectLasso,
    Brush,
    Eraser,
    Smudge,
    ShapeRectangle,
    ShapeRoundedRectangle,
    ShapeEllipse,
    ShapePolygon,
    ShapeStar,
    ShapeLine,
    Pen,
    VectorSelect,
    Artboard,
    Transform,
}

public enum ToolGroup
{
    Navigate,
    Select,
    Paint,
    Shape,
    Structure,
}

/// <param name="NeedsPixelLayer">The tool writes pixels into the active layer (so it must exist, be visible and not locked).</param>
/// <param name="Shortcut">One key (no modifiers). Tools of the same group may share a key; the toolbar cycles through them (Shift+key).</param>
public sealed record ToolInfo(ToolKind Kind, ToolGroup Group, string Name, string Glyph, char Shortcut, bool NeedsPixelLayer, string Hint);

public static class ToolCatalog
{
    public static IReadOnlyList<ToolInfo> All { get; } =
    [
        new(ToolKind.Move, ToolGroup.Navigate, "Move", "✥", 'V', false, "Drag to move the active layer or artboard content."),
        new(ToolKind.Hand, ToolGroup.Navigate, "Pan", "✋", 'H', false, "Drag to pan. Hold Space with any tool, or use the middle mouse button."),
        new(ToolKind.Zoom, ToolGroup.Navigate, "Zoom", "🔍", 'Z', false, "Click to zoom in, Alt+click to zoom out, or use the mouse wheel."),
        new(ToolKind.SelectRectangle, ToolGroup.Select, "Rectangular selection", "▭", 'M', false, "Drag a rectangle. Shift = add, Alt = subtract, Shift+Alt = intersect."),
        new(ToolKind.SelectEllipse, ToolGroup.Select, "Elliptical selection", "◯", 'M', false, "Drag an ellipse. Same modifiers as the rectangle."),
        new(ToolKind.SelectLasso, ToolGroup.Select, "Lasso", "➰", 'L', false, "Draw a free-hand outline; releasing the button closes it."),
        new(ToolKind.Brush, ToolGroup.Paint, "Brush", "🖌", 'B', true, "Paint with the current brush and the foreground color."),
        new(ToolKind.Eraser, ToolGroup.Paint, "Eraser", "⌫", 'E', true, "Erase to transparent with the current brush."),
        new(ToolKind.Smudge, ToolGroup.Paint, "Smudge", "☝", 'S', true, "Drag existing pixels like wet paint. Strength is set in the options bar."),
        new(ToolKind.ShapeRectangle, ToolGroup.Shape, "Rectangle", "▢", 'U', true, "Drag to draw. Shift = square, Alt = from the center."),
        new(ToolKind.ShapeRoundedRectangle, ToolGroup.Shape, "Rounded rectangle", "▣", 'U', true, "Drag to draw. Shift = square, Alt = from the center."),
        new(ToolKind.ShapeEllipse, ToolGroup.Shape, "Ellipse", "⬭", 'U', true, "Drag to draw. Shift = circle, Alt = from the center."),
        new(ToolKind.ShapePolygon, ToolGroup.Shape, "Polygon", "⬠", 'U', true, "Drag from the center. The number of sides is in the options bar."),
        new(ToolKind.ShapeStar, ToolGroup.Shape, "Star", "★", 'U', true, "Drag from the center. Points and inner radius are in the options bar."),
        new(ToolKind.ShapeLine, ToolGroup.Shape, "Line", "╱", 'U', true, "Drag a line. Shift snaps to 45° steps."),
        new(ToolKind.Pen, ToolGroup.Shape, "Pen", "✒", 'P', true, "Click for corner points, drag for smooth points; click the first point to close."),
        new(ToolKind.VectorSelect, ToolGroup.Shape, "Select shape", "⬉", 'K', false, "Click a shape to select it. Drag to move; handles scale and rotate. Double-click or Enter edits its points; Delete removes."),
        new(ToolKind.Artboard, ToolGroup.Structure, "Artboard", "▤", 'A', false, "Drag a rectangle to create an artboard."),
        new(ToolKind.Transform, ToolGroup.Structure, "Transform", "⤢", 'T', true, "Scale, rotate and skew the selection or the layer."),
    ];

    public static ToolInfo Of(ToolKind kind) => All.First(t => t.Kind == kind);

    public static bool IsShape(ToolKind kind) => Of(kind).Group == ToolGroup.Shape && kind is not (ToolKind.Pen or ToolKind.VectorSelect);

    public static bool IsSelection(ToolKind kind) => kind is ToolKind.SelectRectangle or ToolKind.SelectEllipse or ToolKind.SelectLasso;

    /// <summary>The next tool that uses <paramref name="shortcut"/> after <paramref name="current"/> (wraps around), or the first one if current does not use it. Null if no tool has the key.</summary>
    public static ToolInfo? ForShortcut(char shortcut, ToolKind? current)
    {
        ToolInfo[] matches = [.. All.Where(t => char.ToUpperInvariant(t.Shortcut) == char.ToUpperInvariant(shortcut))];
        if (matches.Length == 0) return null;
        int index = current is null ? -1 : Array.FindIndex(matches, t => t.Kind == current);
        return matches[(index + 1) % matches.Length];
    }
}

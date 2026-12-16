using PaintApp.Core.Geometry;

namespace PaintApp.Core.History;

public sealed class PixelPatchCommand(
    string name, IPixelSurface surface, PixelRect rect, byte[] before, byte[] after) : IHistoryCommand
{
    public string Name => name;
    public PixelRect? DirtyRect => rect;
    public long SizeInBytes => before.LongLength + after.LongLength;

    public void Undo() => surface.WritePixels(rect, before);
    public void Redo() => surface.WritePixels(rect, after);
}

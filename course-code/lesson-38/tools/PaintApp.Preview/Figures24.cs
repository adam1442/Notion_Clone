using System.Numerics;
using PaintApp.Core.Vector;

namespace PaintApp.Preview;

/// <summary>
/// Lesson 24. One CPU-reference picture (not a photo of the app, not Photoshop): left = a pen path with four anchors (squares) and their handles;
/// right = the same path after "insert anchor" in the first segment (the shape is unchanged until the new handle is moved), then the new
/// anchor's out-handle dragged (the smooth anchor drags its in-handle to the opposite side) and the last anchor converted to a corner.
/// </summary>
public static class Figures24
{
    private const int W = 300, H = 170;

    public static IEnumerable<RawFigure> Raw
    {
        get
        {
            AnchorPath before = new(
            [
                new Anchor(new Vector2(30, 130), Vector2.Zero, new Vector2(10, -80), AnchorKind.Smooth),
                new Anchor(new Vector2(110, 40), new Vector2(-40, 0), new Vector2(40, 0), AnchorKind.Smooth),
                new Anchor(new Vector2(190, 130), new Vector2(-40, 0), new Vector2(40, 0), AnchorKind.Smooth),
                new Anchor(new Vector2(270, 40), new Vector2(-50, 40), Vector2.Zero, AnchorKind.Smooth),
            ], false);

            AnchorPath after = AnchorEditing.InsertAnchor(before, 0, 0.5f);
            after = AnchorEditing.MoveHandle(after, 1, HandleSide.Out, after.Anchors[1].Position + new Vector2(30, 40));
            after = AnchorEditing.ToggleKind(after, after.Count - 1);

            yield return Figures23.Compose("l24-pen", [(Draw(before), W, H), (Draw(after), W, H)]);
        }
    }

    private static byte[] Draw(AnchorPath path)
    {
        var objects = new List<VectorObject>
        {
            VectorObject.Create("path", path.ToVectorPath(), new VectorStyle { Fill = null, Stroke = new VectorColor(40, 90, 180), StrokeWidth = 4, Cap = LineCap.Round, Join = LineJoin.Round }),
        };
        var guide = new VectorStyle { Fill = null, Stroke = new VectorColor(200, 90, 40), StrokeWidth = 1 };
        foreach (Anchor a in path.Anchors)
        {
            foreach (Vector2 end in new[] { a.AbsoluteIn, a.AbsoluteOut })
            {
                if (end == a.Position) continue;
                objects.Add(VectorObject.Create("handle", ShapeFactory.Line(a.Position.X, a.Position.Y, end.X, end.Y), guide));
                objects.Add(VectorObject.Create("knob", ShapeFactory.Ellipse(end.X, end.Y, 3, 3), new VectorStyle { Fill = new VectorColor(255, 255, 255), Stroke = new VectorColor(200, 90, 40), StrokeWidth = 1 }));
            }
            objects.Add(VectorObject.Create("anchor", ShapeFactory.Rectangle(a.Position.X - 4, a.Position.Y - 4, 8, 8), new VectorStyle { Fill = new VectorColor(255, 255, 255), Stroke = new VectorColor(0, 0, 0), StrokeWidth = 1.5f }));
        }
        return Figures23.Draw([.. objects], W, H, VectorRenderer.Tolerance);
    }
}

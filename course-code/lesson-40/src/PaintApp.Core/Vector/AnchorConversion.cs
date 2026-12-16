using System.Numerics;

namespace PaintApp.Core.Vector;

/// <summary>
/// Shapes from the shape tools are plain <see cref="VectorPath"/>s. To edit their points like pen paths we convert the path to anchors.
///   Line  P            → a corner anchor at P
///   Cubic C1 C2 P      → previous.HandleOut = C1 − previous.Position,  new anchor at P with HandleIn = C2 − P
///   Close              → closed = true; when the last anchor sits exactly on the first one (a rectangle or ellipse path ends where it started) they are merged.
/// Only ONE sub-path is supported (returns null for several or none). An anchor is Smooth when its two handles are non-zero and lie on one line, otherwise Corner.
/// </summary>
public static class AnchorConversion
{
    public static AnchorPath? FromPath(VectorPath path)
    {
        var anchors = new List<Anchor>();
        bool closed = false;
        int p = 0;
        for (int v = 0; v < path.Verbs.Count; v++)
        {
            switch (path.Verbs[v])
            {
                case PathVerb.Move:
                    if (anchors.Count > 0) return null;
                    anchors.Add(new Anchor(path.Points[p++], Vector2.Zero, Vector2.Zero));
                    break;
                case PathVerb.Line:
                    if (anchors.Count == 0 || closed) return null;
                    anchors.Add(new Anchor(path.Points[p++], Vector2.Zero, Vector2.Zero));
                    break;
                case PathVerb.Cubic:
                    if (anchors.Count == 0 || closed) return null;
                    Anchor last = anchors[^1];
                    Vector2 end = path.Points[p + 2];
                    anchors[^1] = last with { HandleOut = path.Points[p] - last.Position };
                    anchors.Add(new Anchor(end, path.Points[p + 1] - end, Vector2.Zero));
                    p += 3;
                    break;
                case PathVerb.Close:
                    closed = true;
                    break;
            }
        }

        if (anchors.Count < 2) return null;
        if (closed && anchors.Count > 2 && Vector2.DistanceSquared(anchors[0].Position, anchors[^1].Position) < 1e-6f)
        {
            anchors[0] = anchors[0] with { HandleIn = anchors[^1].HandleIn };
            anchors.RemoveAt(anchors.Count - 1);
        }

        for (int i = 0; i < anchors.Count; i++)
            anchors[i] = anchors[i] with { Kind = IsSmooth(anchors[i]) ? AnchorKind.Smooth : AnchorKind.Corner };
        return new AnchorPath(anchors, closed);
    }

    private static bool IsSmooth(Anchor a)
    {
        if (a.HandleIn == Vector2.Zero || a.HandleOut == Vector2.Zero) return false;
        float cross = a.HandleIn.X * a.HandleOut.Y - a.HandleIn.Y * a.HandleOut.X;
        float scale = a.HandleIn.Length() * a.HandleOut.Length();
        return MathF.Abs(cross) <= 1e-3f * scale && Vector2.Dot(a.HandleIn, a.HandleOut) < 0f;     // collinear and pointing away from each other
    }
}

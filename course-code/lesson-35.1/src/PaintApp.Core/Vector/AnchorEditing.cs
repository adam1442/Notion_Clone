using System.Numerics;

namespace PaintApp.Core.Vector;

public enum HandleSide
{
    In,
    Out,
}

/// <summary>Pure functions that edit an <see cref="AnchorPath"/> and return a NEW path (so each one is trivially undoable).</summary>
public static class AnchorEditing
{
    /// <summary>Index of the anchor nearest to <paramref name="point"/> within <paramref name="radius"/>, or −1.</summary>
    public static int HitAnchor(AnchorPath path, Vector2 point, float radius)
    {
        int best = -1;
        float bestDistance = radius;
        for (int i = 0; i < path.Count; i++)
        {
            float d = (path.Anchors[i].Position - point).Length();
            if (d <= bestDistance)
            {
                best = i;
                bestDistance = d;
            }
        }
        return best;
    }

    /// <summary>Handle under <paramref name="point"/> (handles of length 0 are invisible and never hit).</summary>
    public static (int Index, HandleSide Side)? HitHandle(AnchorPath path, Vector2 point, float radius)
    {
        (int, HandleSide)? best = null;
        float bestDistance = radius;
        for (int i = 0; i < path.Count; i++)
        {
            Anchor a = path.Anchors[i];
            if (a.HandleIn != Vector2.Zero && (a.AbsoluteIn - point).Length() <= bestDistance)
            {
                best = (i, HandleSide.In);
                bestDistance = (a.AbsoluteIn - point).Length();
            }
            if (a.HandleOut != Vector2.Zero && (a.AbsoluteOut - point).Length() <= bestDistance)
            {
                best = (i, HandleSide.Out);
                bestDistance = (a.AbsoluteOut - point).Length();
            }
        }
        return best;
    }

    public static AnchorPath MoveAnchor(AnchorPath path, int index, Vector2 delta) =>
        path.Replace(index, path.Anchors[index] with { Position = path.Anchors[index].Position + delta });

    /// <summary>
    /// Drags one handle to <paramref name="absolute"/>. A smooth anchor keeps its other handle on the opposite side of the same line
    /// (its length is kept); with <paramref name="breakTangent"/> (Alt in Photoshop-like tools) only this handle moves and the anchor becomes a corner.
    /// </summary>
    public static AnchorPath MoveHandle(AnchorPath path, int index, HandleSide side, Vector2 absolute, bool breakTangent = false)
    {
        Anchor a = path.Anchors[index];
        Vector2 offset = absolute - a.Position;
        Anchor result = side == HandleSide.Out ? a with { HandleOut = offset } : a with { HandleIn = offset };

        if (breakTangent) return path.Replace(index, result with { Kind = AnchorKind.Corner });
        if (a.Kind == AnchorKind.Smooth && offset.LengthSquared() > 0f)
        {
            Vector2 other = side == HandleSide.Out ? a.HandleIn : a.HandleOut;
            Vector2 opposite = -Vector2.Normalize(offset) * other.Length();
            result = side == HandleSide.Out ? result with { HandleIn = opposite } : result with { HandleOut = opposite };
        }
        return path.Replace(index, result);
    }

    /// <summary>
    /// Adds an anchor on segment <paramref name="segment"/> at parameter <paramref name="t"/> (0..1) WITHOUT changing the shape.
    /// A curve is split with de Casteljau: Q = lerp(P0..P3 pairs, t), R = lerp(Q pairs, t), S = lerp(R0, R1, t);
    /// the new anchor is S with handles R0 − S and R1 − S; the neighbours get the shortened handles Q0 − P0 and Q2 − P3.
    /// </summary>
    public static AnchorPath InsertAnchor(AnchorPath path, int segment, float t)
    {
        if (segment < 0 || segment >= path.SegmentCount || !float.IsFinite(t)) return path;
        t = Math.Clamp(t, 0f, 1f);
        int ia = segment, ib = (segment + 1) % path.Count;
        Anchor a = path.Anchors[ia], b = path.Anchors[ib];

        Anchor inserted;
        if (a.HandleOut == Vector2.Zero && b.HandleIn == Vector2.Zero)
        {
            inserted = new Anchor(Vector2.Lerp(a.Position, b.Position, t), Vector2.Zero, Vector2.Zero);
        }
        else
        {
            Vector2 p0 = a.Position, p1 = a.AbsoluteOut, p2 = b.AbsoluteIn, p3 = b.Position;
            Vector2 q0 = Vector2.Lerp(p0, p1, t), q1 = Vector2.Lerp(p1, p2, t), q2 = Vector2.Lerp(p2, p3, t);
            Vector2 r0 = Vector2.Lerp(q0, q1, t), r1 = Vector2.Lerp(q1, q2, t);
            Vector2 s = Vector2.Lerp(r0, r1, t);
            inserted = new Anchor(s, r0 - s, r1 - s, AnchorKind.Smooth);
            a = a with { HandleOut = q0 - p0 };
            b = b with { HandleIn = q2 - p3 };
        }

        var list = path.Anchors.ToList();
        list[ia] = a;
        list[ib] = b;
        list.Insert(ia + 1, inserted);                       // for the closing segment ia + 1 == Count: the new anchor goes last
        return new AnchorPath(list, path.Closed);
    }

    /// <summary>Removes an anchor and joins its neighbours. Returns null when fewer than two anchors would remain (the caller deletes the shape).</summary>
    public static AnchorPath? DeleteAnchor(AnchorPath path, int index)
    {
        if (index < 0 || index >= path.Count) return path;
        if (path.Count <= 2) return null;
        var list = path.Anchors.ToList();
        list.RemoveAt(index);
        return new AnchorPath(list, path.Closed);
    }

    /// <summary>
    /// Corner ⇄ smooth ("convert point"). Corner → smooth gives tangent = (next − previous) / 6 (the Catmull–Rom tangent in Bézier form;
    /// our design), at an open end (one neighbour only) / 3 of the single chord. Smooth → corner removes both handles.
    /// </summary>
    public static AnchorPath ToggleKind(AnchorPath path, int index)
    {
        Anchor a = path.Anchors[index];
        if (a.Kind == AnchorKind.Smooth) return path.Replace(index, a with { HandleIn = Vector2.Zero, HandleOut = Vector2.Zero, Kind = AnchorKind.Corner });

        bool hasPrevious = path.Closed || index > 0, hasNext = path.Closed || index < path.Count - 1;
        Vector2 previous = hasPrevious ? path.Anchors[(index - 1 + path.Count) % path.Count].Position : a.Position;
        Vector2 next = hasNext ? path.Anchors[(index + 1) % path.Count].Position : a.Position;
        Vector2 tangent = (next - previous) / (hasPrevious && hasNext ? 6f : 3f);
        return path.Replace(index, a with { HandleIn = -tangent, HandleOut = tangent, Kind = AnchorKind.Smooth });
    }
}

/// <summary>Connects the pen to the undo system: every edit is one <see cref="VectorSceneEditor"/> step.</summary>
public static class PenEditorExtensions
{
    /// <summary>Adds a new object drawn with the pen. A path with fewer than two anchors is rejected.</summary>
    public static VectorObject? AddPenPath(this VectorSceneEditor editor, string name, AnchorPath anchors, VectorStyle? style = null)
    {
        if (anchors.Count < 2) return null;
        VectorObject obj = VectorObject.Create(name, anchors.ToVectorPath(), style) with { Anchors = anchors };
        editor.Add(obj);
        return obj;
    }

    /// <summary>
    /// Edits the anchors of an object. <paramref name="change"/> returning null deletes the object. Objects without anchors (a plain rectangle) cannot be edited
    /// this way and the call returns false.
    /// </summary>
    public static bool EditAnchors(this VectorSceneEditor editor, Guid id, Func<AnchorPath, AnchorPath?> change, string name = "Edit path")
    {
        VectorObject? obj = editor.Scene.Find(id);
        if (obj?.Anchors is not AnchorPath current) return false;
        AnchorPath? edited = change(current);
        if (edited is null) return editor.Remove(id);
        return editor.Update(id, o => o with { Anchors = edited, Path = edited.ToVectorPath() }, name);
    }
}

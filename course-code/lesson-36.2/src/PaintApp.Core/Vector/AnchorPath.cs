using System.Numerics;

namespace PaintApp.Core.Vector;

public enum AnchorKind
{
    /// <summary>The two handles are independent (a sharp corner when they point in different directions).</summary>
    Corner,

    /// <summary>The handles stay on one straight line through the anchor (their lengths may differ).</summary>
    Smooth,
}

/// <summary>
/// One pen-tool anchor. Handles are stored as OFFSETS from the position, so moving the anchor moves its handles for free.
/// A zero handle means "no handle on this side".
/// </summary>
public readonly record struct Anchor(Vector2 Position, Vector2 HandleIn, Vector2 HandleOut, AnchorKind Kind = AnchorKind.Corner)
{
    public Vector2 AbsoluteIn => Position + HandleIn;

    public Vector2 AbsoluteOut => Position + HandleOut;

    public static Anchor Corner(float x, float y) => new(new Vector2(x, y), Vector2.Zero, Vector2.Zero);
}

/// <summary>
/// Immutable anchor list + closed flag: the EDITABLE form of a path. <see cref="ToVectorPath"/> produces the path the renderer knows.
/// A segment between two anchors is a straight line when the first has no out-handle and the second no in-handle, otherwise one cubic Bézier
/// with control points A.Position + A.HandleOut and B.Position + B.HandleIn.
/// </summary>
public sealed class AnchorPath
{
    public static AnchorPath Empty { get; } = new([], false);

    private readonly Anchor[] _anchors;

    public AnchorPath(IEnumerable<Anchor> anchors, bool closed)
    {
        _anchors = [.. anchors];
        foreach (Anchor a in _anchors)
            if (!Finite(a.Position) || !Finite(a.HandleIn) || !Finite(a.HandleOut)) throw new ArgumentException("Anchors must be finite.", nameof(anchors));
        Closed = closed && _anchors.Length >= 2;
    }

    public IReadOnlyList<Anchor> Anchors => _anchors;

    public int Count => _anchors.Length;

    public bool Closed { get; }

    /// <summary>Number of segments: n − 1 for an open path, n for a closed one (the last anchor connects back to the first).</summary>
    public int SegmentCount => _anchors.Length < 2 ? 0 : Closed ? _anchors.Length : _anchors.Length - 1;

    public AnchorPath Add(Anchor anchor) => new([.. _anchors, anchor], Closed);

    public AnchorPath Replace(int index, Anchor anchor)
    {
        Anchor[] copy = [.. _anchors];
        copy[index] = anchor;
        return new AnchorPath(copy, Closed);
    }

    public AnchorPath WithClosed(bool closed) => new(_anchors, closed);

    public VectorPath ToVectorPath()
    {
        if (_anchors.Length == 0) return VectorPath.Empty;
        var b = new PathBuilder().MoveTo(_anchors[0].Position.X, _anchors[0].Position.Y);
        for (int s = 0; s < SegmentCount; s++)
        {
            Anchor a = _anchors[s], c = _anchors[(s + 1) % _anchors.Length];
            if (a.HandleOut == Vector2.Zero && c.HandleIn == Vector2.Zero) b.LineTo(c.Position.X, c.Position.Y);
            else b.CubicTo(a.AbsoluteOut.X, a.AbsoluteOut.Y, c.AbsoluteIn.X, c.AbsoluteIn.Y, c.Position.X, c.Position.Y);
        }
        if (Closed) b.Close();
        return b.Build();
    }

    private static bool Finite(Vector2 v) => float.IsFinite(v.X) && float.IsFinite(v.Y);
}

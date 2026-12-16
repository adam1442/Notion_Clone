using System.Numerics;
using PaintApp.Core.Geometry;
using PaintApp.Core.Selection;

namespace PaintApp.Core.Vector;

/// <summary>Straight (non-premultiplied) RGBA8 color.</summary>
public readonly record struct VectorColor(byte R, byte G, byte B, byte A = 255)
{
    public static VectorColor Black => new(0, 0, 0);

    /// <summary>Premultiplied color for a pixel that the shape covers by <paramref name="coverage"/> (0..1): rgb·a, a with a = A/255 · coverage.</summary>
    public Vector4 Premultiplied(float coverage)
    {
        float a = A / 255f * Math.Clamp(coverage, 0f, 1f);
        return new Vector4(R / 255f * a, G / 255f * a, B / 255f * a, a);
    }
}

/// <summary>Appearance of an object. An immutable record: changing a property creates a new object (<c>style with { StrokeWidth = 4 }</c>), which is exactly what undo needs.</summary>
public sealed record VectorStyle
{
    public VectorColor? Fill { get; init; } = new VectorColor(0x33, 0x66, 0xCC);

    public FillRule FillRule { get; init; } = FillRule.NonZero;

    public VectorColor? Stroke { get; init; }

    /// <summary>Stroke width in device pixels.</summary>
    public float StrokeWidth { get; init; } = 1f;

    public LineCap Cap { get; init; } = LineCap.Butt;

    public LineJoin Join { get; init; } = LineJoin.Miter;

    /// <summary>Largest allowed (miter length ÷ stroke width) before a miter join turns into a bevel. SVG's default is 4.</summary>
    public float MiterLimit { get; init; } = 4f;

    /// <summary>"On, off, on, off…" lengths in pixels; null or empty = solid.</summary>
    public IReadOnlyList<float>? Dash { get; init; }

    public float DashOffset { get; init; }

    public bool HasStroke => Stroke is not null && float.IsFinite(StrokeWidth) && StrokeWidth > 0f;

    public StrokeGeometry Geometry => new(StrokeWidth, Cap, Join, MiterLimit);
}

/// <summary>One editable shape: its path (local coordinates), its transform, its look. Nothing here is pixels.</summary>
public sealed record VectorObject(Guid Id, string Name, VectorPath Path, Affine2 Transform, VectorStyle Style, bool Visible = true)
{
    public static VectorObject Create(string name, VectorPath path, VectorStyle? style = null, Affine2? transform = null) =>
        new(Guid.NewGuid(), name, path, transform ?? Affine2.Identity, style ?? new VectorStyle());

    /// <summary>A transform that is not a finite, invertible matrix makes the object invisible instead of throwing during drawing.</summary>
    public bool IsDrawable => Visible && Transform.IsFinite && !Path.IsEmpty;

    /// <summary>
    /// Editable anchors (lesson 24) when the shape was drawn with the pen. null for shapes from <see cref="ShapeFactory"/>.
    /// Invariant kept by <c>PenEditorExtensions</c>: when this is not null, <see cref="Path"/> equals <c>Anchors.ToVectorPath()</c>.
    /// </summary>
    public AnchorPath? Anchors { get; init; }
}

/// <summary>An ordered, IMMUTABLE list of objects (index 0 = bottom). Every change returns a new scene, so an undo command only keeps two references.</summary>
public sealed class VectorScene
{
    public static VectorScene Empty { get; } = new([]);

    private readonly VectorObject[] _objects;

    private VectorScene(VectorObject[] objects) => _objects = objects;

    public IReadOnlyList<VectorObject> Objects => _objects;

    public int Count => _objects.Length;

    public VectorObject? Find(Guid id) => Array.Find(_objects, o => o.Id == id);

    public VectorScene Add(VectorObject obj)
    {
        if (Find(obj.Id) is not null) throw new ArgumentException("An object with this id already exists.", nameof(obj));
        return new VectorScene([.. _objects, obj]);
    }

    public VectorScene Remove(Guid id) => Find(id) is null ? this : new VectorScene([.. _objects.Where(o => o.Id != id)]);

    /// <summary>Replaces the object that has the same id; unknown id = no change.</summary>
    public VectorScene Replace(VectorObject obj)
    {
        int i = Array.FindIndex(_objects, o => o.Id == obj.Id);
        if (i < 0) return this;
        VectorObject[] copy = [.. _objects];
        copy[i] = obj;
        return new VectorScene(copy);
    }

    /// <summary>Moves an object to <paramref name="index"/> (clamped) in the z-order.</summary>
    public VectorScene Reorder(Guid id, int index)
    {
        int from = Array.FindIndex(_objects, o => o.Id == id);
        if (from < 0) return this;
        var list = _objects.ToList();
        VectorObject item = list[from];
        list.RemoveAt(from);
        list.Insert(Math.Clamp(index, 0, list.Count), item);
        return new VectorScene([.. list]);
    }

    /// <summary>The topmost visible object hit at <paramref name="point"/> (canvas pixels), or null.</summary>
    public VectorObject? HitTest(Vector2 point, float tolerance = 2f)
    {
        for (int i = _objects.Length - 1; i >= 0; i--)
            if (VectorRenderer.HitTest(_objects[i], point, tolerance)) return _objects[i];
        return null;
    }
}

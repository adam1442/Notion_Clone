using System.Numerics;
using PaintApp.Core.Geometry;
using PaintApp.Core.Layers;

namespace PaintApp.Core.Artboards;

/// <summary>
/// Background of an artboard: straight (non-premultiplied) RGBA8. Alpha 0 = transparent (the default; the viewer draws a checkerboard).
/// Our design: the background is NOT a pixel layer. It is a property of the board that the compositor paints under the board's layers,
/// so it costs no memory, cannot be painted on by accident, and changing it never touches pixels.
/// </summary>
public readonly record struct ArtboardBackground(byte R, byte G, byte B, byte A)
{
    public static ArtboardBackground Transparent => default;

    public static ArtboardBackground White => new(255, 255, 255, 255);

    public bool IsTransparent => A == 0;

    /// <summary>Premultiplied, each channel 0..1 (what the compositor uses).</summary>
    public Vector4 Premultiplied
    {
        get
        {
            float a = A / 255f;
            return new Vector4(R / 255f * a, G / 255f * a, B / 255f * a, a);
        }
    }

    /// <summary>"#RRGGBBAA" (upper-case hex), the form used in the .paintdoc manifest.</summary>
    public string ToHex() => $"#{R:X2}{G:X2}{B:X2}{A:X2}";

    public static bool TryParseHex(string? text, out ArtboardBackground value)
    {
        value = default;
        if (text is not { Length: 9 } || text[0] != '#') return false;
        if (!byte.TryParse(text.AsSpan(1, 2), System.Globalization.NumberStyles.AllowHexSpecifier, null, out byte r)) return false;
        if (!byte.TryParse(text.AsSpan(3, 2), System.Globalization.NumberStyles.AllowHexSpecifier, null, out byte g)) return false;
        if (!byte.TryParse(text.AsSpan(5, 2), System.Globalization.NumberStyles.AllowHexSpecifier, null, out byte b)) return false;
        if (!byte.TryParse(text.AsSpan(7, 2), System.Globalization.NumberStyles.AllowHexSpecifier, null, out byte a)) return false;
        value = new ArtboardBackground(r, g, b, a);
        return true;
    }
}

/// <summary>
/// An artboard (lesson 22, our design). In Photoshop an artboard is "a container that acts like a special layer group" whose layers are
/// clipped by the artboard bounds (Adobe Learn, see the lesson's sources). We keep that idea and build it on what already exists:
/// an artboard IS a top-level <see cref="LayerGroup"/> (its <see cref="Group"/>) plus three facts the group does not have:
/// <see cref="Bounds"/>, <see cref="Background"/> and <see cref="Locked"/>. The name, visibility, opacity, mask and children are the
/// group's own, so the Layers panel, undo, copy and the .paintdoc already know them.
/// Setters are internal on purpose: every change goes through <see cref="ArtboardEditor"/>, which also pushes the undo step.
/// </summary>
public sealed class Artboard
{
    internal Artboard(LayerGroup group, PixelRect bounds, ArtboardBackground background)
    {
        Group = group;
        Bounds = bounds;
        Background = background;
    }

    public LayerGroup Group { get; }

    public Guid Id => Group.Id;

    public string Name => Group.Name;

    /// <summary>Where the board lies on the shared canvas. Layers keep their pixels outside it; they are only clipped when shown or exported.</summary>
    public PixelRect Bounds { get; internal set; }

    public ArtboardBackground Background { get; internal set; }

    /// <summary>A locked board refuses move and resize (Photoshop can lock "the position of an artboard and its contents").</summary>
    public bool Locked { get; internal set; }

    public override string ToString() => $"{Name} {Bounds.Width}x{Bounds.Height} @({Bounds.X},{Bounds.Y}){(Locked ? " locked" : "")}";
}

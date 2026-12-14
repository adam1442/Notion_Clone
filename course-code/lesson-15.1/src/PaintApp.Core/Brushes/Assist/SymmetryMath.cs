using System.Numerics;

namespace PaintApp.Core.Brushes.Assist;

/// <summary>
/// Turns every dab into its symmetric copies. A reflection across a line equals a rotation plus a flip of one tip axis:
/// vertical axis: angle -> -angle and FlipX toggled; horizontal axis: angle -> -angle and FlipY toggled (derivation in lesson 15).
/// Copies keep every other property (flow, opacity, color, texture depth, dual seed).
/// </summary>
public static class SymmetryMath
{
    public static int CopiesPerDab(StrokeAssist assist) => assist.Symmetry switch
    {
        SymmetryKind.Vertical or SymmetryKind.Horizontal => 2,
        SymmetryKind.Both => 4,
        SymmetryKind.Radial => assist.RadialCount,
        _ => 1,
    };

    public static Dab MirrorVertical(in Dab d, Vector2 axis) =>
        d with { Position = new Vector2(2f * axis.X - d.Position.X, d.Position.Y), Angle = -d.Angle, FlipX = !d.FlipX };

    public static Dab MirrorHorizontal(in Dab d, Vector2 axis) =>
        d with { Position = new Vector2(d.Position.X, 2f * axis.Y - d.Position.Y), Angle = -d.Angle, FlipY = !d.FlipY };

    /// <summary>Rotation by <paramref name="radians"/> around <paramref name="center"/>, clockwise on screen (y points down), like <see cref="Dab.Angle"/>.</summary>
    public static Dab Rotate(in Dab d, Vector2 center, float radians)
    {
        Vector2 r = d.Position - center;
        float c = MathF.Cos(radians), s = MathF.Sin(radians);
        return d with { Position = center + new Vector2(c * r.X - s * r.Y, s * r.X + c * r.Y), Angle = d.Angle + radians };
    }

    /// <summary>
    /// Replaces <c>dabs[from..]</c> by each dab followed by its copies (dab-major order, so "last dab wins" rules of the
    /// opacity ceiling keep working per dab). Does nothing when symmetry is off.
    /// </summary>
    public static void Expand(List<Dab> dabs, int from, StrokeAssist assist)
    {
        int copies = CopiesPerDab(assist);
        if (copies <= 1 || from >= dabs.Count) return;

        Dab[] originals = [.. dabs.Skip(from)];
        dabs.RemoveRange(from, dabs.Count - from);
        Vector2 axis = assist.Axis;

        foreach (Dab d in originals)
        {
            dabs.Add(d);
            switch (assist.Symmetry)
            {
                case SymmetryKind.Vertical:
                    dabs.Add(MirrorVertical(d, axis));
                    break;
                case SymmetryKind.Horizontal:
                    dabs.Add(MirrorHorizontal(d, axis));
                    break;
                case SymmetryKind.Both:
                    dabs.Add(MirrorVertical(d, axis));
                    dabs.Add(MirrorHorizontal(d, axis));
                    dabs.Add(Rotate(d, axis, MathF.PI));
                    break;
                case SymmetryKind.Radial:
                    for (int k = 1; k < assist.RadialCount; k++)
                        dabs.Add(Rotate(d, axis, MathF.Tau * k / assist.RadialCount));
                    break;
            }
        }
    }
}

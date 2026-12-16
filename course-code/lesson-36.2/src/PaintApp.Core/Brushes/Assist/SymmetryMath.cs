using System.Numerics;

namespace PaintApp.Core.Brushes.Assist;

/// <summary>
/// Turns every dab into its symmetric copies. A reflection across a line equals a rotation plus a flip of one tip axis:
/// vertical axis: angle -> -angle and FlipX toggled; horizontal axis: angle -> -angle and FlipY toggled (derivation in lesson 15).
/// Lesson 30 generalizes this to a line at ANY angle θ (our derivation, checked by a test against the tip's coverage function):
///   position:  p' = c + Refl(θ)·(p − c),  Refl(θ) = [[cos 2θ, sin 2θ], [sin 2θ, −cos 2θ]]
///   tip:       angle' = 2θ − π − angle,  FlipX toggled      (θ = 90° gives the old vertical rule: angle' = −angle)
/// Copies keep every other property (flow, opacity, color, texture depth, dual seed).
/// </summary>
public static class SymmetryMath
{
    public static int CopiesPerDab(StrokeAssist assist) => assist.Symmetry switch
    {
        SymmetryKind.Vertical or SymmetryKind.Horizontal or SymmetryKind.Line => 2,
        SymmetryKind.Both => 4,
        SymmetryKind.Radial => assist.RadialCount,
        SymmetryKind.Kaleidoscope => 2 * assist.RadialCount,
        _ => 1,
    };

    public static Dab MirrorVertical(in Dab d, Vector2 axis) =>
        d with { Position = new Vector2(2f * axis.X - d.Position.X, d.Position.Y), Angle = -d.Angle, FlipX = !d.FlipX };

    public static Dab MirrorHorizontal(in Dab d, Vector2 axis) =>
        d with { Position = new Vector2(d.Position.X, 2f * axis.Y - d.Position.Y), Angle = -d.Angle, FlipY = !d.FlipY };

    /// <summary>Reflects a point across the line through <paramref name="center"/> whose direction is <paramref name="theta"/> radians (clockwise on screen).</summary>
    public static Vector2 Reflect(Vector2 p, Vector2 center, float theta)
    {
        float c2 = MathF.Cos(2f * theta), s2 = MathF.Sin(2f * theta);
        Vector2 r = p - center;
        return center + new Vector2(c2 * r.X + s2 * r.Y, s2 * r.X - c2 * r.Y);
    }

    /// <summary>Mirror image of a dab across the line through <paramref name="center"/> at <paramref name="theta"/> radians.</summary>
    public static Dab MirrorLine(in Dab d, Vector2 center, float theta) =>
        d with { Position = Reflect(d.Position, center, theta), Angle = 2f * theta - MathF.PI - d.Angle, FlipX = !d.FlipX };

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
        float theta = assist.AxisAngleDegrees * MathF.PI / 180f;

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
                case SymmetryKind.Line:
                    dabs.Add(MirrorLine(d, axis, theta));
                    break;
                case SymmetryKind.Kaleidoscope:
                    // R_k·d and its mirror image, for k = 0 .. N-1 (k = 0 is d itself, already added)
                    dabs.Add(MirrorLine(d, axis, theta));
                    for (int k = 1; k < assist.RadialCount; k++)
                    {
                        Dab r = Rotate(d, axis, MathF.Tau * k / assist.RadialCount);
                        dabs.Add(r);
                        dabs.Add(MirrorLine(r, axis, theta));
                    }

                    break;
            }
        }
    }
}

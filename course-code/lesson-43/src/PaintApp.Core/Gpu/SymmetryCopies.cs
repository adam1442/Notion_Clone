using System.Numerics;
using PaintApp.Core.Brushes;
using PaintApp.Core.Brushes.Assist;

namespace PaintApp.Core.Gpu;

/// <summary>
/// ONE symmetric copy of a dab, written as data instead of code (lesson 40): position <c>p' = Center + M·(p − Center)</c>, angle <c>a' = AngleSign·a + AngleOffset</c>,
/// and a toggle for each tip flip. Every rule of <see cref="SymmetryMath"/> (mirror across a vertical/horizontal/any line, rotation) has this shape, so the GPU can
/// receive a dab ONCE plus a list of <see cref="SymmetryCopy"/> and let the vertex shader make the copies (instancing) instead of the CPU multiplying the dab list.
/// </summary>
public readonly record struct SymmetryCopy(float M00, float M01, float M10, float M11, Vector2 Center, float AngleSign, float AngleOffset, bool ToggleX, bool ToggleY)
{
    public static SymmetryCopy Identity => new(1f, 0f, 0f, 1f, Vector2.Zero, 1f, 0f, false, false);

    public Dab Apply(in Dab d)
    {
        Vector2 r = d.Position - Center;
        return d with
        {
            Position = Center + new Vector2(M00 * r.X + M01 * r.Y, M10 * r.X + M11 * r.Y),
            Angle = AngleSign * d.Angle + AngleOffset,
            FlipX = d.FlipX ^ ToggleX,
            FlipY = d.FlipY ^ ToggleY,
        };
    }
}

/// <summary>Builds the copy list of a <see cref="StrokeAssist"/> in EXACTLY the order of <see cref="SymmetryMath.Expand"/> (copy 0 is the dab itself); a test proves the equality for every kind.</summary>
public static class SymmetryCopies
{
    /// <summary>The shader's uniform arrays have this many entries: Kaleidoscope with RadialCount 32 gives 64 (the maximum).</summary>
    public const int Max = 64;

    public static IReadOnlyList<SymmetryCopy> Build(StrokeAssist assist)
    {
        Vector2 c = assist.Axis;
        float theta = assist.AxisAngleDegrees * MathF.PI / 180f;
        var list = new List<SymmetryCopy> { SymmetryCopy.Identity with { Center = c } };
        switch (assist.Symmetry)
        {
            case SymmetryKind.Vertical:
                list.Add(new SymmetryCopy(-1f, 0f, 0f, 1f, c, -1f, 0f, true, false));
                break;
            case SymmetryKind.Horizontal:
                list.Add(new SymmetryCopy(1f, 0f, 0f, -1f, c, -1f, 0f, false, true));
                break;
            case SymmetryKind.Both:
                list.Add(new SymmetryCopy(-1f, 0f, 0f, 1f, c, -1f, 0f, true, false));
                list.Add(new SymmetryCopy(1f, 0f, 0f, -1f, c, -1f, 0f, false, true));
                list.Add(Rotation(c, MathF.PI));
                break;
            case SymmetryKind.Radial:
                for (int k = 1; k < assist.RadialCount; k++) list.Add(Rotation(c, MathF.Tau * k / assist.RadialCount));
                break;
            case SymmetryKind.Line:
                list.Add(Reflection(c, theta, 0f));
                break;
            case SymmetryKind.Kaleidoscope:
                list.Add(Reflection(c, theta, 0f));
                for (int k = 1; k < assist.RadialCount; k++)
                {
                    float phi = MathF.Tau * k / assist.RadialCount;
                    list.Add(Rotation(c, phi));
                    list.Add(Reflection(c, theta, phi));   // the mirror image of the rotated dab
                }

                break;
        }

        return list;
    }

    private static SymmetryCopy Rotation(Vector2 center, float phi)
    {
        float cs = MathF.Cos(phi), sn = MathF.Sin(phi);
        return new SymmetryCopy(cs, -sn, sn, cs, center, 1f, phi, false, false);
    }

    /// <summary>Reflection across the line at <paramref name="theta"/>, applied AFTER a rotation by <paramref name="phi"/> (phi = 0: the plain mirror).</summary>
    private static SymmetryCopy Reflection(Vector2 center, float theta, float phi)
    {
        float c2 = MathF.Cos(2f * theta), s2 = MathF.Sin(2f * theta), cs = MathF.Cos(phi), sn = MathF.Sin(phi);
        // R · Rot(phi), with R = [[c2, s2], [s2, -c2]] and Rot = [[cs, -sn], [sn, cs]]
        return new SymmetryCopy(c2 * cs + s2 * sn, -c2 * sn + s2 * cs, s2 * cs - c2 * sn, -s2 * sn - c2 * cs, center, -1f, 2f * theta - MathF.PI - phi, true, false);
    }
}

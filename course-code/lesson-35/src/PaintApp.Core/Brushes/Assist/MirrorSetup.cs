using System.Numerics;

namespace PaintApp.Core.Brushes.Assist;

/// <summary>The one-click mirror setups of the Mirror panel (our design; Photoshop's Symmetry presets are not copied).</summary>
public enum MirrorPreset
{
    Off,
    Vertical,
    Horizontal,
    Quad,
    Diagonal,
    Radial6,
    Mandala8,
}

/// <summary>
/// Puts a <see cref="StrokeAssist"/> into a preset and keeps its axis on the canvas (lesson 32c). The reason this exists: the default axis is
/// (0, 0). "Vertical" with that axis mirrors across the LEFT EDGE of the canvas, so the copy is painted outside and nothing seems to happen.
/// </summary>
public static class MirrorSetup
{
    public static Vector2 CanvasCenter(int width, int height) => new(width / 2f, height / 2f);

    public static void CenterOn(StrokeAssist assist, int width, int height) => assist.Axis = CanvasCenter(width, height);

    public static void Apply(StrokeAssist assist, MirrorPreset preset, int width, int height)
    {
        if (preset == MirrorPreset.Off)
        {
            assist.Symmetry = SymmetryKind.None;
            return;
        }

        CenterOn(assist, width, height);
        switch (preset)
        {
            case MirrorPreset.Vertical: assist.Symmetry = SymmetryKind.Vertical; break;
            case MirrorPreset.Horizontal: assist.Symmetry = SymmetryKind.Horizontal; break;
            case MirrorPreset.Quad: assist.Symmetry = SymmetryKind.Both; break;
            case MirrorPreset.Diagonal:
                assist.AxisAngleDegrees = 45f;
                assist.Symmetry = SymmetryKind.Line;
                break;
            case MirrorPreset.Radial6:
                assist.RadialCount = 6;
                assist.Symmetry = SymmetryKind.Radial;
                break;
            case MirrorPreset.Mandala8:
                assist.RadialCount = 8;
                assist.AxisAngleDegrees = 90f;
                assist.Symmetry = SymmetryKind.Kaleidoscope;
                break;
        }
    }

    /// <summary>A new or opened document: keep the user's mirror, but never leave the axis outside the canvas (or at the untouched default corner).</summary>
    public static void FitToCanvas(StrokeAssist assist, int width, int height)
    {
        Vector2 a = assist.Axis;
        bool outside = a.X < 0 || a.Y < 0 || a.X > width || a.Y > height;
        if (outside || a == Vector2.Zero) CenterOn(assist, width, height);
    }
}

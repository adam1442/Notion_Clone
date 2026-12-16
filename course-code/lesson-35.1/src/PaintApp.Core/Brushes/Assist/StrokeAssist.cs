using System.ComponentModel;
using System.Numerics;
using System.Runtime.CompilerServices;

namespace PaintApp.Core.Brushes.Assist;

public enum SymmetryKind
{
    None,

    /// <summary>Mirror across the vertical line x = Axis.X.</summary>
    Vertical,

    /// <summary>Mirror across the horizontal line y = Axis.Y.</summary>
    Horizontal,

    /// <summary>Both mirrors: four dabs (rotation by 180 degrees around Axis is the product of the two).</summary>
    Both,

    /// <summary>RadialCount copies rotated around Axis by multiples of 360 / RadialCount degrees.</summary>
    Radial,

    /// <summary>Lesson 30: mirror across ONE line through <c>Axis</c> at <c>AxisAngleDegrees</c> (90 = vertical, 0 = horizontal, 45 = the diagonal).</summary>
    Line,

    /// <summary>Lesson 30: RadialCount rotated copies, each also mirrored across the line (2·N copies, the dihedral group D_N — a "mandala").</summary>
    Kaleidoscope,
}

/// <summary>
/// Painting-assist settings of the document/tool (not of one brush, so they are not an <c>IBrushParameter</c> and are not stored in presets):
/// path stabilizer and symmetry. Bound to the UI; read when a stroke starts or a point arrives.
/// Lesson 32c: it raises <see cref="PropertyChanged"/>. Before, a slider wrote into it and nobody knew — the guides on the canvas could not follow,
/// and a preset applied from code never reached the panel. Only a REAL change raises (the clamp may return the old value).
/// </summary>
public sealed class StrokeAssist : INotifyPropertyChanged
{
    public event PropertyChangedEventHandler? PropertyChanged;

    private void Raise([CallerMemberName] string? name = null) => PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));

    /// <summary>Stabilizer length in canvas pixels, 0 (off) .. 200. The brush follows the pointer on a "string" of about this length.</summary>
    public float SmoothingLength
    {
        get;
        set
        {
            float v = Math.Clamp(value, 0f, 200f);
            if (field == v) return;
            field = v;
            Raise();
        }
    }

    /// <summary>true: when the pointer is released, the stroke continues straight to the last raw point.</summary>
    public bool CatchUp
    {
        get;
        set
        {
            if (field == value) return;
            field = value;
            Raise();
        }
    } = true;

    public SymmetryKind Symmetry
    {
        get;
        set
        {
            if (field == value) return;
            field = value;
            Raise();
        }
    }

    /// <summary>Center of symmetry in canvas pixels. NOTE: the default is (0, 0), the top-left corner; <see cref="MirrorSetup"/> moves it to the middle of the canvas.</summary>
    public Vector2 Axis
    {
        get;
        set
        {
            if (field == value) return;
            field = value;
            Raise();
            Raise(nameof(AxisX));
            Raise(nameof(AxisY));
        }
    }

    public float AxisX { get => Axis.X; set => Axis = new Vector2(value, Axis.Y); }

    public float AxisY { get => Axis.Y; set => Axis = new Vector2(Axis.X, value); }

    /// <summary>Direction of the mirror line for <see cref="SymmetryKind.Line"/> and <see cref="SymmetryKind.Kaleidoscope"/>, degrees clockwise on screen, folded into [0, 180).</summary>
    public float AxisAngleDegrees
    {
        get;
        set
        {
            float v = ((value % 180f) + 180f) % 180f;
            if (field == v) return;
            field = v;
            Raise();
        }
    } = 90f;

    /// <summary>Segments of radial symmetry, 2 .. 32.</summary>
    public int RadialCount
    {
        get;
        set
        {
            int v = Math.Clamp(value, 2, 32);
            if (field == v) return;
            field = v;
            Raise();
        }
    } = 6;
}

using System.Numerics;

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
}

/// <summary>
/// Painting-assist settings of the document/tool (not of one brush, so they are not an <c>IBrushParameter</c> and are not stored in presets):
/// path stabilizer and symmetry. Mutable and bound to the UI; read when a stroke starts or a point arrives.
/// </summary>
public sealed class StrokeAssist
{
    /// <summary>Stabilizer length in canvas pixels, 0 (off) .. 200. The brush follows the pointer on a "string" of about this length.</summary>
    public float SmoothingLength { get; set => field = Math.Clamp(value, 0f, 200f); }

    /// <summary>true: when the pointer is released, the stroke continues straight to the last raw point.</summary>
    public bool CatchUp { get; set; } = true;

    public SymmetryKind Symmetry { get; set; }

    /// <summary>Center of symmetry in canvas pixels.</summary>
    public Vector2 Axis { get; set; }

    public float AxisX { get => Axis.X; set => Axis = new Vector2(value, Axis.Y); }

    public float AxisY { get => Axis.Y; set => Axis = new Vector2(Axis.X, value); }

    /// <summary>Segments of radial symmetry, 2 .. 32.</summary>
    public int RadialCount { get; set => field = Math.Clamp(value, 2, 32); } = 6;
}

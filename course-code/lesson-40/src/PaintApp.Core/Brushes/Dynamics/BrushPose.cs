using PaintApp.Core.Brushes.Engine;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>
/// Brush Pose (our design, an <see cref="IInputFilter"/>): replaces pressure, tilt or pen rotation of every sample with a fixed value,
/// so a mouse can drive tilt-based brushes and a pen can ignore its pressure. It has no per-dab effect (Order 50 only documents "first").
/// Our Tilt is one number 0..1 (not Photoshop's separate Tilt X and Tilt Y).
/// </summary>
public sealed class BrushPose : BrushParameter<BrushPose>, IInputFilter
{
    public override int Order => 50;

    public bool OverridePressure { get; set; }

    public float Pressure { get; set => field = Math.Clamp(value, 0f, 1f); } = 1f;

    public bool OverrideTilt { get; set; }

    public float Tilt { get; set => field = Math.Clamp(value, 0f, 1f); }

    public bool OverrideRotation { get; set; }

    /// <summary>Degrees, wrapped to [0, 360). Converted to radians (clockwise on screen) for <see cref="StrokePoint.Rotation"/>.</summary>
    public float RotationDegrees
    {
        get;
        set
        {
            float wrapped = value % 360f;
            field = wrapped < 0f ? wrapped + 360f : wrapped;
        }
    }

    public override void Apply(ref DabDraft dab, in DabContext context) { }

    public StrokePoint Filter(StrokePoint point) => point with
    {
        Pressure = OverridePressure ? Pressure : point.Pressure,
        Tilt = OverrideTilt ? Tilt : point.Tilt,
        Rotation = OverrideRotation ? RotationDegrees * (MathF.PI / 180f) : point.Rotation,
    };
}

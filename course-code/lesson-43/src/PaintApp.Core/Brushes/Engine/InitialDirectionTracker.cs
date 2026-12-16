namespace PaintApp.Core.Brushes.Engine;

/// <summary>
/// Remembers "the direction the stroke started in" for the control source <c>InitialDirection</c> (lesson 43).
/// Our design: until the pointer has travelled <see cref="LockDistance"/> pixels the value follows the latest segment
/// (a one-pixel wobble must not decide the whole stroke); after that it is frozen for the rest of the stroke.
/// A third-party book says Photoshop locks after about 2 px; Adobe does not document a number, so ours is a choice, not a copy.
/// </summary>
public struct InitialDirectionTracker
{
    public const float LockDistance = 4f;

    /// <summary>Radians (atan2(dy, dx)); 0 before the first segment.</summary>
    public float Direction { get; private set; }

    public bool IsLocked { get; private set; }

    public void Reset()
    {
        Direction = 0f;
        IsLocked = false;
    }

    /// <summary>Call once per non-empty segment, with its direction and the arc length from the stroke start to the segment's END.</summary>
    public void Observe(float segmentDirection, float arcLengthAtEnd)
    {
        if (IsLocked) return;
        Direction = segmentDirection;
        if (arcLengthAtEnd >= LockDistance) IsLocked = true;
    }
}

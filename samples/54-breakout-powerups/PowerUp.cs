using OpenTK.Mathematics;

namespace LearnOpenGL.BreakoutPowerupsLesson;

/// <summary>
/// PowerUp inherits its state and rendering functions from GameObject
/// but also holds extra information to state its active duration and whether it is activated or not.
/// The type of PowerUp is stored as a string.
/// </summary>
public sealed class PowerUp : GameObject
{
    private static readonly Vector2 PowerUpSize = new(60.0f, 20.0f);
    private static readonly Vector2 PowerUpVelocity = new(0.0f, 150.0f);

    // powerup state
    public string Type;
    public float Duration;
    public bool Activated;

    // constructor
    public PowerUp(string type, Vector3 color, float duration, Vector2 position, Texture2D texture)
        : base(position, PowerUpSize, texture, color, PowerUpVelocity)
    {
        Type = type;
        Duration = duration;
        Activated = false;
    }
}

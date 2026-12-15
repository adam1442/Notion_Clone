using OpenTK.Mathematics;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

/// <summary>
/// Container object for holding all state relevant for a single game object entity.
/// Each object in the game likely needs the minimal of state as described within GameObject.
/// </summary>
public class GameObject
{
    // object state (public fields, like the C++ class: this lets us write Player.Position.X -= velocity)
    public Vector2 Position, Size, Velocity;
    public Vector3 Color;
    public float Rotation;
    public bool IsSolid;
    public bool Destroyed;
    // render state
    public Texture2D? Sprite;

    // constructor(s)
    public GameObject()
    {
        Position = Vector2.Zero;
        Size = Vector2.One;
        Velocity = Vector2.Zero;
        Color = Vector3.One;
        Rotation = 0.0f;
        Sprite = null;
        IsSolid = false;
        Destroyed = false;
    }

    // (default arguments of the C++ constructor become nullable parameters, since Vector3/Vector2 are not compile-time constants)
    public GameObject(Vector2 pos, Vector2 size, Texture2D sprite, Vector3? color = null, Vector2? velocity = null)
    {
        Position = pos;
        Size = size;
        Velocity = velocity ?? Vector2.Zero;
        Color = color ?? Vector3.One;
        Rotation = 0.0f;
        Sprite = sprite;
        IsSolid = false;
        Destroyed = false;
    }

    // draw sprite
    public virtual void Draw(SpriteRenderer renderer)
    {
        if (Sprite is not null)
            renderer.DrawSprite(Sprite, Position, Size, Rotation, Color);
    }
}

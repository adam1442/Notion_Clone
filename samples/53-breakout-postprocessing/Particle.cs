using OpenTK.Mathematics;

namespace LearnOpenGL.BreakoutPostprocessingLesson;

/// <summary>Represents a single particle and its state.</summary>
public struct Particle
{
    public Vector2 Position, Velocity;
    public Vector4 Color;
    public float Life;

    // (a parameterless struct constructor, C# 10+; without it a default Particle would have Color = 0)
    public Particle()
    {
        Position = Vector2.Zero;
        Velocity = Vector2.Zero;
        Color = Vector4.One;
        Life = 0.0f;
    }
}

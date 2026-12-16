using System.Numerics;
using PaintApp.Core.Input;

namespace PaintApp.Core.Brushes.Engine;

/// <summary>Mutable working copy of a dab that the parameter stages edit in order. Values may go out of range; ToDab clamps.</summary>
public struct DabDraft
{
    public Vector2 Position;
    public float Diameter;
    public float Flow;
    public float Angle;
    public float Roundness;
    public bool FlipX;
    public bool FlipY;

    /// <summary>Straight RGB 0..1; starts as the brush's foreground color.</summary>
    public Vector3 Color;

    /// <summary>Per-dab opacity ceiling 0..1 (Transfer / Opacity Jitter). Starts at 1 = no ceiling.</summary>
    public float Opacity;

    /// <summary>Per-dab texture depth 0..1 (Texture parameter). 0 = the dab is not textured.</summary>
    public float TextureDepth;

    /// <summary>Dual-brush lattice seed (0..1). Negative = this dab has no dual brush.</summary>
    public float DualSeed;

    /// <summary>Noise grain seed (0..1). Negative = this dab has no noise.</summary>
    public float NoiseSeed;

    /// <summary>How many dabs this point produces (set by the Count stage; capped by <see cref="DabPipeline.MaxCopies"/>).</summary>
    public int Count;

    public DabDraft(Vector2 position, float diameter, float flow, Vector3 color = default)
    {
        Position = position;
        Diameter = diameter;
        Flow = flow;
        Angle = 0f;
        Roundness = 1f;
        FlipX = false;
        FlipY = false;
        Color = color;
        Opacity = 1f;
        TextureDepth = 0f;
        DualSeed = -1f;
        NoiseSeed = -1f;
        Count = 1;
    }

    public readonly Dab ToDab() => new(
        Position,
        MathF.Max(1f, Diameter),
        Math.Clamp(Flow, 0f, 1f),
        Angle,
        Math.Clamp(Roundness, 0.01f, 1f),
        FlipX,
        FlipY,
        Vector3.Clamp(Color, Vector3.Zero, Vector3.One),
        Math.Clamp(Opacity, 0f, 1f),
        Math.Clamp(TextureDepth, 0f, 1f),
        DualSeed < 0f ? -1f : Math.Clamp(DualSeed, 0f, 1f),
        NoiseSeed < 0f ? -1f : Math.Clamp(NoiseSeed, 0f, 1f));
}

/// <summary>Read-only facts about the dab being produced. All random numbers must come from <see cref="Rand"/>.</summary>
/// <param name="Point">Interpolated pen sample at this dab (position, pressure, tilt, rotation, wheel).</param>
/// <param name="Direction">Direction of travel in radians (atan2(dy, dx)); 0 until the pointer has moved.</param>
/// <param name="Distance">Arc length in pixels from the stroke start to this dab.</param>
/// <param name="Index">Zero-based dab number within the stroke (copies share it).</param>
/// <param name="Rng">Stroke random source (seeded).</param>
/// <param name="Copy">0 for the first dab of a point; 1.. for extra copies (Count > 1).</param>
/// <param name="InitialDirection">Lesson 43: radians; the direction the stroke started in (see <see cref="InitialDirectionTracker"/>). 0 until the pointer has moved.</param>
public readonly record struct DabContext(StrokePoint Point, float Direction, float Distance, long Index, DabRandom Rng, int Copy = 0, float InitialDirection = 0f)
{
    /// <summary>Uniform [0, 1) for this dab and copy on the given channel.</summary>
    public float Rand(int channel) => Rng.Value(Index, Copy, channel);

    /// <summary>Uniform [-1, 1).</summary>
    public float RandSigned(int channel) => Rng.Signed(Index, Copy, channel);
}

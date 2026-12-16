using PaintApp.Core.Brushes.Engine;

namespace PaintApp.Core.Brushes.Dynamics;

/// <summary>
/// Where a dynamic parameter takes its 0..1 control value from. New sources are appended at the END (presets store the NAME, never the number)
/// and need exactly two things: a value here and one <see cref="ControlSources.Register"/> line. <see cref="DynamicValue"/>, the pipeline and the editor stay untouched.
/// </summary>
public enum ControlSource
{
    Off,
    Pressure,
    Tilt,
    PenRotation,
    Direction,
    Fade,
    /// <summary>Lesson 43: the direction of the first <see cref="InitialDirectionTracker.LockDistance"/> pixels of the stroke, frozen afterwards.</summary>
    InitialDirection,
    /// <summary>Lesson 43: the airbrush finger wheel (0..1). A device without one reports 1.</summary>
    Wheel,
}

/// <summary>Reads one control value in [0, 1] for one dab. Must be pure: same context, same answer (the stroke has to be replayable).</summary>
public delegate float ControlReader(in DabContext context, int fadeSteps);

public static class ControlSources
{
    /// <summary>Largest id that can be registered (the table is an array indexed by the enum value).</summary>
    public const int MaxId = 255;

    private static readonly Lock Gate = new();
    private static ControlReader?[] _table = BuiltIns();

    /// <summary>Raw control value in [0, 1]. Off, and any id nobody registered, return 1 (full effect, no control).</summary>
    public static float Read(ControlSource source, in DabContext context, int fadeSteps)
    {
        ControlReader?[] table = Volatile.Read(ref _table);   // registration swaps the whole array, so a reader never sees a half-written table
        int id = (int)source;
        return (uint)id < (uint)table.Length && table[id] is { } read ? read(in context, fadeSteps) : 1f;
    }

    /// <summary>Adds a source. Throws for Off, ids outside 1..<see cref="MaxId"/>, a null reader, or an id that is already taken.</summary>
    public static void Register(ControlSource source, ControlReader reader)
    {
        ArgumentNullException.ThrowIfNull(reader);
        int id = (int)source;
        if (id < 1 || id > MaxId) throw new ArgumentOutOfRangeException(nameof(source), $"control source id must be 1..{MaxId}, got {id}");

        lock (Gate)
        {
            ControlReader?[] old = _table;
            if (id < old.Length && old[id] is not null) throw new InvalidOperationException($"control source {id} ({source}) is already registered");
            ControlReader?[] next = new ControlReader?[Math.Max(old.Length, id + 1)];
            Array.Copy(old, next, old.Length);
            next[id] = reader;
            Volatile.Write(ref _table, next);
        }
    }

    /// <summary>Removes a source added by <see cref="Register"/> (tests clean up with it). Built-in sources cannot be removed.</summary>
    public static bool Unregister(ControlSource source)
    {
        int id = (int)source;
        if (id < 1 || id > MaxId || Enum.IsDefined(source)) return false;
        lock (Gate)
        {
            ControlReader?[] old = _table;
            if (id >= old.Length || old[id] is null) return false;
            ControlReader?[] next = (ControlReader?[])old.Clone();
            next[id] = null;
            Volatile.Write(ref _table, next);
            return true;
        }
    }

    public static bool IsRegistered(ControlSource source)
    {
        ControlReader?[] table = Volatile.Read(ref _table);
        int id = (int)source;
        return (uint)id < (uint)table.Length && table[id] is not null;
    }

    /// <summary>Fractional part in [0, 1), also for negative inputs (-0.25 -> 0.75).</summary>
    public static float Wrap01(float x) => x - MathF.Floor(x);

    private static ControlReader?[] BuiltIns()
    {
        var table = new ControlReader?[(int)ControlSource.Wheel + 1];
        table[(int)ControlSource.Pressure] = static (in DabContext c, int _) => Math.Clamp(c.Point.Pressure, 0f, 1f);
        table[(int)ControlSource.Tilt] = static (in DabContext c, int _) => Math.Clamp(c.Point.Tilt, 0f, 1f);
        table[(int)ControlSource.PenRotation] = static (in DabContext c, int _) => Wrap01(c.Point.Rotation / MathF.Tau);
        table[(int)ControlSource.Direction] = static (in DabContext c, int _) => Wrap01(c.Direction / MathF.Tau);
        table[(int)ControlSource.Fade] = static (in DabContext c, int fadeSteps) => 1f - Math.Clamp(c.Index / (float)Math.Max(1, fadeSteps), 0f, 1f);
        table[(int)ControlSource.InitialDirection] = static (in DabContext c, int _) => Wrap01(c.InitialDirection / MathF.Tau);
        table[(int)ControlSource.Wheel] = static (in DabContext c, int _) => Math.Clamp(c.Point.Wheel, 0f, 1f);
        return table;
    }
}

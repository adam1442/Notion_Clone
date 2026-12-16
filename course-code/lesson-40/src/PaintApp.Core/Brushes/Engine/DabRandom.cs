namespace PaintApp.Core.Brushes.Engine;

/// <summary>Stable integer id for a named random stream, so each parameter draws its own independent numbers.</summary>
public static class RandomChannel
{
    /// <summary>FNV-1a (32 bit) of the name. Call once (static readonly), not per dab.</summary>
    public static int Of(string name)
    {
        unchecked
        {
            uint hash = 2166136261u;
            foreach (char c in name)
            {
                hash ^= c;
                hash *= 16777619u;
            }
            return (int)hash;
        }
    }
}

/// <summary>
/// Counter-based random numbers: the value depends only on (seed, dab index, copy, channel).
/// Stateless, so adding or disabling another parameter never shifts the numbers of the others.
/// Design: SplitMix64 finalizer applied three times; NOT cryptographic and NOT Photoshop's generator.
/// </summary>
public readonly record struct DabRandom(ulong Seed)
{
    /// <summary>Uniform value in [0, 1).</summary>
    public float Value(long dabIndex, int copy, int channel)
    {
        unchecked
        {
            ulong h = Mix(Seed + 0x9E3779B97F4A7C15UL * (ulong)(dabIndex + 1));
            h = Mix(h ^ (0xD6E8FEB86659FD93UL * (ulong)(copy + 1)));
            h = Mix(h ^ (0xA24BAED4963EE407UL * (uint)channel + 0x9FB21C651E98DF25UL));
            return (h >> 40) * (1f / (1 << 24));
        }
    }

    /// <summary>Uniform value in [-1, 1).</summary>
    public float Signed(long dabIndex, int copy, int channel) => Value(dabIndex, copy, channel) * 2f - 1f;

    private static ulong Mix(ulong z)
    {
        unchecked
        {
            z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
            z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
            return z ^ (z >> 31);
        }
    }
}

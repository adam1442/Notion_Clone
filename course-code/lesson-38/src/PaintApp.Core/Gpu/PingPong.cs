namespace PaintApp.Core.Gpu;

/// <summary>
/// Two resources that swap roles after every pass (lesson 38). A shader may not read the texture it is drawing into, so a pass that
/// needs "what is there now" (smudge, a blend mode with a backdrop, an iterated blur) reads <see cref="Read"/>, writes <see cref="Write"/>, and then
/// <see cref="Swap"/>s. The class knows nothing about OpenGL: <typeparamref name="T"/> is a RenderTarget on the GPU and a byte[] in a test.
/// </summary>
public sealed class PingPong<T>(T first, T second) where T : class
{
    /// <summary>The result of the previous pass (what the next pass samples).</summary>
    public T Read { get; private set; } = first;

    /// <summary>Where the next pass draws.</summary>
    public T Write { get; private set; } = second;

    /// <summary>How many swaps happened = how many passes were finished.</summary>
    public int Swaps { get; private set; }

    public void Swap()
    {
        (Read, Write) = (Write, Read);
        Swaps++;
    }

    /// <summary>Runs <paramref name="passes"/> passes; <paramref name="pass"/> receives (read, write, pass index). After it, <see cref="Read"/> holds the final image.</summary>
    public void Run(int passes, Action<T, T, int> pass)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(passes);
        for (int i = 0; i < passes; i++)
        {
            pass(Read, Write, i);
            Swap();
        }
    }
}

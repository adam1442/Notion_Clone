using System.Collections.Concurrent;

namespace PaintApp.Core.Threading;

/// <summary>
/// "Run this later on the UI thread" (lesson 34). The Core never knows WPF: the window gives it a Dispatcher-backed implementation,
/// the tests give it <see cref="ManualUiScheduler"/>, so every UI hand-over can be driven step by step in a test.
/// </summary>
public interface IUiScheduler
{
    /// <summary>May be called from any thread. Must not run the action before returning to the caller (that would break the "UI thread only" promise).</summary>
    void Post(Action action);
}

/// <summary>Test double: queues the actions; the test decides when "the UI thread" runs them (<see cref="RunPending"/>).</summary>
public sealed class ManualUiScheduler : IUiScheduler
{
    private readonly ConcurrentQueue<Action> _queue = new();

    public int Pending => _queue.Count;

    public void Post(Action action) => _queue.Enqueue(action);

    /// <summary>Runs everything queued so far (and what those actions queue) on the calling thread. Returns how many ran.</summary>
    public int RunPending()
    {
        int ran = 0;
        while (_queue.TryDequeue(out Action? action))
        {
            action();
            ran++;
        }

        return ran;
    }
}

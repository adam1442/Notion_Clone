namespace PaintApp.Core.Threading;

/// <summary>
/// A mailbox: the UI enqueues work, the render callback runs it when the GL context is current.
/// Not thread-safe on purpose — in WPF both sides run on the UI thread.
/// </summary>
public sealed class DeferredActions
{
    private readonly Queue<Action> _queue = new();

    public int Count => _queue.Count;

    public void Enqueue(Action action) => _queue.Enqueue(action);

    /// <summary>Runs the actions queued so far, in order. Actions added while running wait for the next call.</summary>
    public void RunAll()
    {
        int count = _queue.Count;
        for (int i = 0; i < count; i++)
            _queue.Dequeue()();
    }
}

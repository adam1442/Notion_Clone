// A tiny stand-in for the WPF message loop so the demo also runs on Linux.
// It uses the same method names as WPF, so the profiler recognises the "UI thread".
using System.Collections.Concurrent;
using System.Runtime.CompilerServices;

namespace System.Windows.Threading;

public sealed class Dispatcher
{
    readonly ConcurrentQueue<Action> _queue = new();
    readonly AutoResetEvent _signal = new(false);
    volatile bool _closed;
    public void Post(Action a) { _queue.Enqueue(a); _signal.Set(); }
    public void Shutdown() { _closed = true; _signal.Set(); }
    [MethodImpl(MethodImplOptions.NoInlining)] public void Run() => PushFrame();
    [MethodImpl(MethodImplOptions.NoInlining)] void PushFrame() => PushFrameImpl();
    [MethodImpl(MethodImplOptions.NoInlining)]
    void PushFrameImpl()
    {
        while (GetMessage(out var work)) work();
    }
    [MethodImpl(MethodImplOptions.NoInlining)]
    bool GetMessage(out Action work)
    {
        while (!_queue.TryDequeue(out work))
        {
            if (_closed) return false;
            _signal.WaitOne();
        }
        return true;
    }
}

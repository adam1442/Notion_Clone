namespace ProfilerHost.Core.Analysis.Cpu;

/// <summary>
/// The sample profiler only says "managed code" or "outside managed code". These tables turn the second case into
/// "waiting" where the method is known to block, and find the runtime's own parked threads. Maintained by hand:
/// add entries with a fixture or a recorded stack as evidence (CPU_ANALYSIS.md).
/// </summary>
public static class WaitClassifier
{
    /// <summary>How many frames from the top are searched: the blocking call is often under a P/Invoke stub.</summary>
    private const int Depth = 4;

    // "Type.Method" suffixes; a trailing * matches any method name starting with the text.
    private static readonly string[] Blocking =
    [
        "System.Threading.Thread.Sleep*", "System.Threading.Thread.Join*",
        "System.Threading.Monitor.Wait", "System.Threading.Monitor.ObjWait", "System.Threading.Monitor.Enter*",
        "System.Threading.Monitor.ReliableEnter*", "System.Threading.Lock.*",
        "System.Threading.WaitHandle.Wait*", "System.Threading.LowLevelLifoSemaphore.Wait*", "System.Threading.LowLevelMonitor.Wait*",
        "System.Threading.SemaphoreSlim.Wait*", "System.Threading.ManualResetEventSlim.Wait",
        "System.Threading.Tasks.Task.Wait*", "System.Threading.Tasks.Task.InternalWait*",
        "System.Console.ReadLine", "System.Console.ReadKey", "System.ConsolePal.ReadKey", "System.IO.StdInStreamReader.*",
        "System.Net.Sockets.Socket.Receive*", "System.Net.Sockets.Socket.Accept*", "System.Net.Sockets.Socket.Connect*",
        "System.Net.Sockets.Socket.Poll", "System.Net.Sockets.Socket.Select", "System.Net.Sockets.Socket.Send*",
        "System.Net.Sockets.SocketAsyncEngine.EventLoop",
        "System.IO.RandomAccess.Read*", "System.IO.RandomAccess.Write*", "System.IO.RandomAccess.FlushToDisk",
        "System.IO.Pipes.PipeStream.Read*", "System.IO.Pipes.NamedPipeServerStream.WaitForConnection",
        "System.Diagnostics.Process.WaitForExit*",
        "MS.Win32.UnsafeNativeMethods.GetMessageW", "MS.Win32.UnsafeNativeMethods.MsgWaitForMultipleObjectsEx",
        "MS.Win32.UnsafeNativeMethods.WaitMessage", "System.Windows.Threading.Dispatcher.GetMessage",
        "System.Windows.Forms.Application+ComponentManager.*",
        "Interop+Kernel32.ReadFile", "Interop+Kernel32.WaitForSingleObject", "Interop+Sys.Read", "Interop+Sys.Poll",
    ];

    public static SampleKind Classify(bool external, IReadOnlyList<string> leafFirst)
    {
        if (!external) return SampleKind.Running;
        for (var i = 0; i < Math.Min(Depth, leafFirst.Count); i++)
            foreach (var entry in Blocking)
                if (Matches(leafFirst[i], entry)) return SampleKind.Waiting;
        return SampleKind.Native;
    }

    private static bool Matches(string method, string entry) =>
        entry[^1] == '*' ? method.StartsWith(entry.AsSpan(0, entry.Length - 1), StringComparison.Ordinal) : method == entry;

    /// <summary>
    /// Flags for a whole stack. A stack with user code is never idle. `CounterGroup` is the thread our own recording
    /// makes the runtime create, so it is hidden even while running.
    /// </summary>
    public static byte IdleFlags(IReadOnlyList<string> leafFirst, bool hasUserCode)
    {
        if (hasUserCode) return 0;
        var parked = false;
        var waits = false;
        foreach (var m in leafFirst)
        {
            if (m.StartsWith("System.Diagnostics.Tracing.CounterGroup.PollForValues", StringComparison.Ordinal)) return CpuData.NodeAlwaysIdle;
            if (m.StartsWith("System.Threading.LowLevelLifoSemaphore.Wait", StringComparison.Ordinal)) waits = true;
            if (m is "System.Threading.PortableThreadPool+WorkerThread.WorkerThreadStart") parked |= waits;
            if (m is "System.Threading.PortableThreadPool+GateThread.GateThreadStart" or "System.Threading.TimerQueue.TimerThread"
                or "System.Net.Sockets.SocketAsyncEngine.EventLoop" or "System.Threading.PortableThreadPool+IOCompletionPoller.Poll"
                or "System.Threading.PortableThreadPool+WaitThread.WaitThreadStart" or "System.GC.RunFinalizers")
                parked = true;
        }
        return parked ? CpuData.NodeIdleWhenWaiting : (byte)0;
    }
}

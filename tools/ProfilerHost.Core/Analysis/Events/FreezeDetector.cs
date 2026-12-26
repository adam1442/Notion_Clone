namespace ProfilerHost.Core.Analysis.Events;

/// <summary>One frame as the detector sees it. `Key` is "Namespace.Type.Method".</summary>
public readonly record struct Frame(int Method, string Key, bool IsUser);

/// <summary>One sample of the watched thread.</summary>
public readonly record struct FreezeSample(double TMs, int Node, bool Running, bool Idle);

public sealed record FreezeWindow(double FromMs, double DurationMs);

public sealed record DetectedFreeze(
    double StartMs, double DurationMs, string Severity, string Kind, string Confidence, string Phase, bool Ongoing,
    int? CulpritMethod, int? LeafMethod, int Node, int Samples, double GcPauseMs, double LockWaitMs);

public sealed record FreezeResult(IReadOnlyList<DetectedFreeze> Freezes, double StartupBusyMs);

/// <summary>
/// Finds stretches in which a thread never returned to its message loop (docs/profiler/UI_FREEZE.md). Pure: it works
/// on samples, so everything it says is an estimate with the sampling interval as resolution.
/// </summary>
public static class FreezeDetector
{
    public const double DefaultThresholdMs = 100, JankyMs = 50, HangMs = 250;

    public static string Severity(double ms) => ms >= HangMs ? "hang" : ms >= DefaultThresholdMs ? "freeze" : "janky";

    /// <summary>The thread is waiting for the next window message: the UI is responsive.</summary>
    public static bool IsPumpIdle(IReadOnlyList<Frame> leafFirst, bool running)
    {
        for (var i = 0; i < Math.Min(3, leafFirst.Count); i++)
        {
            var f = leafFirst[i];
            if (f.IsUser) continue;
            if (f.Key.EndsWith("GetMessage", StringComparison.Ordinal) || f.Key.EndsWith("GetMessageW", StringComparison.Ordinal)
                || f.Key.EndsWith("WaitMessage", StringComparison.Ordinal)) return true;
        }
        // The native wait can be inlined into the loop itself.
        return leafFirst.Count > 0 && (leafFirst[0].Key.EndsWith("Dispatcher.PushFrameImpl", StringComparison.Ordinal)
            || !running && leafFirst[0].Key.EndsWith("RunMessageLoop", StringComparison.Ordinal));
    }

    /// <summary>A sample gap longer than this (and not explained by a GC pause) is missing data, not one long freeze.</summary>
    public const double MaxGapMs = 1000;

    private static readonly string[] ModalCalls =
    [
        ".UnsafeNativeMethods.MessageBox", ".MessageBoxW", ".MessageBox.ShowCore", ".IFileDialog.Show", ".IFileOpenDialog.Show",
        ".IFileSaveDialog.Show", ".GetOpenFileName", ".GetSaveFileName", ".CommonItemDialog.RunDialog", ".FileDialog.RunDialog",
        ".OleDoDragDrop", ".Window.DragMove",
    ];

    /// <summary>
    /// A message box, file dialog or drag operation runs its own native message loop: the thread is outside managed code
    /// for as long as the user keeps it open, but the window still answers. Only framework frames above the first user
    /// frame count, so work that user code does inside such a loop is still reported.
    /// </summary>
    public static bool IsModalWait(IReadOnlyList<Frame> leafFirst, bool running)
    {
        if (running) return false;
        for (var i = 0; i < Math.Min(4, leafFirst.Count) && !leafFirst[i].IsUser; i++)
            foreach (var call in ModalCalls)
                if (leafFirst[i].Key.EndsWith(call, StringComparison.Ordinal)) return true;
        return false;
    }

    private static readonly (string Kind, string[] Patterns)[] Rules =
    [
        ("sleep", ["System.Threading.Thread.Sleep"]),
        ("syncOverAsync", ["System.Threading.Tasks.Task.Wait", "System.Threading.Tasks.Task.InternalWait", "System.Threading.Tasks.Task.SpinThenBlockingWait",
            "System.Threading.Tasks.Task`1.get_Result", "System.Threading.Tasks.Task<", "System.Runtime.CompilerServices.TaskAwaiter"]),
        ("lock", ["System.Threading.Monitor.Enter", "System.Threading.Monitor.ReliableEnter", "System.Threading.Monitor.TryEnter",
            "System.Threading.Lock.Enter", "System.Threading.Lock.TryEnter", "System.Threading.SemaphoreSlim.Wait",
            "System.Threading.ReaderWriterLockSlim.", "System.Threading.Mutex.", "System.Threading.Monitor.Wait",
            "System.Threading.Monitor.ObjWait", "System.Threading.WaitHandle.Wait", "System.Threading.ManualResetEventSlim.Wait",
            "System.Threading.CountdownEvent.Wait", "System.Threading.Barrier.SignalAndWait", "System.Threading.Thread.Join"]),
        ("syncIo", ["System.IO.RandomAccess.", "System.IO.File.Read", "System.IO.File.Write", "System.IO.File.Open", "System.IO.File.Append",
            "System.IO.File.Copy", "System.IO.FileStream.", "System.IO.Strategies.", "System.IO.StreamReader.Read", "System.IO.StreamWriter.",
            "System.IO.Directory.", "System.Diagnostics.Process.WaitForExit", "System.Net.Sockets.Socket.Receive", "System.Net.Sockets.Socket.Send", "System.Net.Sockets.Socket.Connect",
            "System.Net.Sockets.NetworkStream.Read", "System.Net.Http.HttpClient.Send", "System.Net.Dns.GetHost", "Microsoft.Data.SqlClient.", "System.Data.SqlClient."]),
    ];

    /// <summary>Why one sample was busy. A generic `Result` getter or awaiter only counts when the thread is not running.</summary>
    public static string Classify(IReadOnlyList<Frame> leafFirst, bool running)
    {
        // Outermost reason wins: Task.Wait is implemented with Monitor.Wait, and it is the Task that explains it.
        for (var i = leafFirst.Count - 1; i >= 0; i--)
        {
            if (leafFirst[i].IsUser) continue;
            var key = leafFirst[i].Key;
            foreach (var (kind, patterns) in Rules)
                foreach (var p in patterns)
                    if (key.StartsWith(p, StringComparison.Ordinal)) return kind;
        }
        return running ? "busy" : "unknown";
    }

    public static FreezeResult Detect(
        IReadOnlyList<FreezeSample> samples, Func<int, IReadOnlyList<Frame>> frames, double intervalMs,
        IReadOnlyList<FreezeWindow> gcPauses, IReadOnlyList<FreezeWindow> lockWaits, bool isUi, double recordingEndMs,
        double thresholdMs = DefaultThresholdMs)
    {
        var result = new List<DetectedFreeze>();
        double startupBusy = 0;
        var idleCache = new Dictionary<(int, bool), bool>();
        bool Idle(FreezeSample s)
        {
            if (!isUi) return s.Idle;
            if (!idleCache.TryGetValue((s.Node, s.Running), out var idle)) idleCache[(s.Node, s.Running)] = idle = IsPumpIdle(frames(s.Node), s.Running) || IsModalWait(frames(s.Node), s.Running);
            return idle;
        }

        bool IsHole(double a, double b) => b - a > Math.Max(MaxGapMs, 20 * intervalMs) && Overlap(gcPauses, a, b) < (b - a) / 2;

        var i = 0;
        while (i < samples.Count)
        {
            if (Idle(samples[i])) { i++; continue; }
            var j = i;
            while (j + 1 < samples.Count && !Idle(samples[j + 1]) && !IsHole(samples[j].TMs, samples[j + 1].TMs)) j++;
            var from = Math.Max(0, samples[i].TMs - intervalMs / 2);
            var to = samples[j].TMs + intervalMs / 2;
            var duration = to - from;
            var first = i;
            var ongoing = j == samples.Count - 1 && recordingEndMs - samples[j].TMs < 10 * intervalMs;
            i = j + 1;
            if (duration < thresholdMs) continue;

            // Before the loop was ever entered the app is starting up, not frozen.
            if (isUi && first == 0 && !frames(samples[0].Node).Any(f => f.Key.EndsWith("Dispatcher.PushFrameImpl", StringComparison.Ordinal)
                || f.Key.EndsWith("RunMessageLoop", StringComparison.Ordinal)))
            {
                startupBusy = duration;
                continue;
            }

            var kinds = new Dictionary<string, double>(StringComparer.Ordinal);
            var culprits = new Dictionary<int, double>();
            var leaves = new Dictionary<int, double>();
            var nodes = new Dictionary<int, double>();
            var shutdown = false;
            double total = 0;
            for (var k = first; k <= j; k++)
            {
                var s = samples[k];
                var weight = k == first ? intervalMs : s.TMs - samples[k - 1].TMs;
                var stack = frames(s.Node);
                total += weight;
                Bump(kinds, Classify(stack, s.Running), weight);
                Bump(nodes, s.Node, weight);
                if (stack.Count == 0) continue;
                Bump(leaves, stack[0].Method, weight);
                foreach (var f in stack)
                    if (f.IsUser) { Bump(culprits, f.Method, weight); break; }
                shutdown |= stack.Any(f => f.Key.Contains("Dispatcher.ShutdownImpl", StringComparison.Ordinal));
            }
            if (shutdown) continue;

            var gc = Overlap(gcPauses, from, to);
            var locked = Overlap(lockWaits, from, to);
            var (kind, share) = kinds.OrderByDescending(p => p.Value).Select(p => (p.Key, p.Value / total)).First();
            // Events are exact, frame names are a guess: a GC pause or a contention that covers half of it wins.
            if (gc >= duration / 2) (kind, share) = ("gc", Math.Min(1, gc / duration));
            else if (locked >= duration / 2) (kind, share) = ("lock", Math.Min(1, locked / duration));
            var count = j - first + 1;
            var holes = count * intervalMs < duration / 2;
            var confidence = holes || count < 5 || kind == "unknown" ? "low" : share >= 0.8 ? "high" : share >= 0.5 ? "medium" : "low";

            result.Add(new(from, duration, Severity(duration), kind, confidence, "run", ongoing,
                culprits.Count > 0 ? Top(culprits) : null, leaves.Count > 0 ? Top(leaves) : null, Top(nodes), count, gc, locked));
        }
        return new(result, startupBusy);
    }

    private static void Bump<T>(Dictionary<T, double> map, T key, double by) where T : notnull => map[key] = map.GetValueOrDefault(key) + by;

    private static int Top(Dictionary<int, double> map) => map.MaxBy(p => p.Value).Key;

    private static double Overlap(IReadOnlyList<FreezeWindow> windows, double from, double to)
    {
        double sum = 0;
        foreach (var w in windows) sum += Math.Max(0, Math.Min(to, w.FromMs + w.DurationMs) - Math.Max(from, w.FromMs));
        return sum;
    }
}

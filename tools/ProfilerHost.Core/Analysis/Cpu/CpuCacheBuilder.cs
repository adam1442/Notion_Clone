namespace ProfilerHost.Core.Analysis.Cpu;

/// <summary>A method as the trace names it.</summary>
public readonly record struct RawMethod(string FullName, string Module, string? ModulePath = null, int Token = 0, Guid PdbGuid = default);

/// <summary>A call stack already interned by <see cref="CpuCacheBuilder.Stack"/>.</summary>
public readonly record struct StackRef(int Node, byte ManagedKind, byte ExternalKind, bool Truncated);

/// <summary>
/// Turns samples (time order) into the cache: merges methods, interns stacks in a trie, classifies, and derives each
/// sample's duration from timestamps. It knows nothing about TraceEvent, so tests can feed it by hand.
/// </summary>
public sealed class CpuCacheBuilder
{
    /// <summary>The sample profiler records at most this many frames, cutting off the outermost callers.</summary>
    public const int MaxStackDepth = 100;
    public const int MaxSamples = 8_000_000;

    private readonly List<RawMethod> _methods = [new("[External code]", ""), new("[Deeper callers not recorded]", "")];
    private readonly Dictionary<(string Module, string Name), int> _methodIds = [];
    private readonly List<int> _parents = [];
    private readonly List<int> _nodeMethods = [];
    private readonly List<byte> _flags = [];
    private readonly Dictionary<(int Parent, int Method), int> _nodes = [];
    private readonly List<SampleRecord> _samples = [];
    private readonly Dictionary<int, ThreadState> _threads = [];
    private readonly List<ThreadState> _threadList = [];
    private long _truncated;

    private sealed class ThreadState(int id, int index)
    {
        public readonly int Id = id, Index = index;
        public uint First, Last;
        public int Count;
        public readonly HashSet<int> Leaves = [];
    }

    public bool Capped { get; private set; }
    public long SampleCount => _samples.Count;

    public int Method(in RawMethod m)
    {
        if (_methodIds.TryGetValue((m.Module, m.FullName), out var id)) return id; // tiered code versions merge here
        _methodIds[(m.Module, m.FullName)] = id = _methods.Count;
        _methods.Add(m);
        return id;
    }

    public bool IsGcPoll(int method) => IsGcPollHelper(_methods[method].FullName);

    public static bool IsGcPollHelper(string fullName) =>
        fullName.StartsWith("System.Threading.Thread.PollGC", StringComparison.Ordinal) ||
        fullName.StartsWith("System.Threading.Thread.<PollGC>", StringComparison.Ordinal);

    /// <param name="leafFirst">Method ids from <see cref="Method"/>, the running method first.</param>
    public StackRef Stack(IReadOnlyList<int> leafFirst)
    {
        var truncated = leafFirst.Count >= MaxStackDepth;
        var node = truncated ? Node(-1, CpuData.TruncatedMethod) : -1;
        for (var i = leafFirst.Count - 1; i >= 0; i--) node = Node(node, leafFirst[i]);
        if (node < 0) node = Node(-1, CpuData.ExternalMethod); // a sample without managed frames

        var keys = leafFirst.Select(id => MethodNames.Key(_methods[id].FullName)).ToArray();
        var user = leafFirst.Any(id => id > CpuData.TruncatedMethod && !MethodNames.IsFrameworkModule(_methods[id].Module));
        _flags[node] = WaitClassifier.IdleFlags(keys, user);
        return new(node, (byte)WaitClassifier.Classify(false, keys), (byte)WaitClassifier.Classify(true, keys), truncated);
    }

    private int Node(int parent, int method)
    {
        if (_nodes.TryGetValue((parent, method), out var node)) return node;
        _nodes[(parent, method)] = node = _parents.Count;
        _parents.Add(parent);
        _nodeMethods.Add(method);
        _flags.Add(0);
        return node;
    }

    public void Add(int threadId, double timeMs, bool external, in StackRef stack, int ilOffset = -1)
    {
        if (_samples.Count >= MaxSamples)
        {
            Capped = true;
            return;
        }
        var time = (uint)Math.Clamp(timeMs * 1000, 0, uint.MaxValue);
        if (!_threads.TryGetValue(threadId, out var t))
        {
            if (_threadList.Count >= ushort.MaxValue) return;
            _threads[threadId] = t = new(threadId, _threadList.Count) { First = time };
            _threadList.Add(t);
        }
        var kind = (SampleKind)(external ? stack.ExternalKind : stack.ManagedKind);
        var flags = _flags[stack.Node];
        var idle = flags == CpuData.NodeAlwaysIdle || (flags == CpuData.NodeIdleWhenWaiting && kind != SampleKind.Running);
        _samples.Add(new SampleRecord
        {
            TimeUs = time,
            WeightUs = t.Count == 0 ? 0 : time - t.Last, // the raw delta; clamped once the median is known
            Node = stack.Node,
            IlOffset = ilOffset,
            Thread = (ushort)t.Index,
            Kind = kind,
            Flags = idle ? SampleRecord.Idle : (byte)0,
        });
        t.Last = time;
        t.Count++;
        t.Leaves.Add(stack.Node);
        if (stack.Truncated) _truncated++;
    }

    /// <summary>
    /// Weight rule: a sample stands for the time since the previous sample of the same thread. The first sample of a
    /// thread, and one after a hole longer than max(10 × median, 50 ms), stands for one median interval.
    /// </summary>
    public void Write(string path, double durationMs, long lostEvents, double buildMs, long peakWorkingSet)
    {
        var histogram = new int[20_001]; // 0.05 ms buckets up to 1 s
        long deltas = 0;
        foreach (var s in _samples)
            if (s.WeightUs > 0)
            {
                histogram[Math.Min(s.WeightUs / 50, 20_000)]++;
                deltas++;
            }
        uint median = 1000; // nothing to measure: one sample per thread
        for (long seen = 0, i = 0; deltas > 0 && i < histogram.Length; i++)
            if ((seen += histogram[i]) * 2 >= deltas)
            {
                median = (uint)Math.Max(25, i * 50); // the lower edge of the bucket
                break;
            }

        var limit = Math.Max(10L * median, 50_000);
        var holeLimit = Math.Max(10L * median, 100_000);
        var gaps = new List<Gap>();
        var span = System.Runtime.InteropServices.CollectionsMarshal.AsSpan(_samples);
        long previous = -1;
        foreach (ref var s in span)
        {
            if (s.WeightUs == 0 || s.WeightUs > limit) s.WeightUs = median;
            if (previous >= 0 && s.TimeUs - previous > holeLimit && gaps.Count < 100)
                gaps.Add(new Gap(previous / 1000.0, s.TimeUs / 1000.0));
            previous = s.TimeUs;
        }

        var (methods, threads) = Describe();
        var meta = new CpuMeta(Math.Max(durationMs, previous / 1000.0), median / 1000.0, _samples.Count, lostEvents, _truncated,
            Capped, [.. gaps], threads, buildMs, peakWorkingSet);
        CpuData.Write(path, meta, methods, _parents, _nodeMethods, _flags, _samples);
    }

    private (MethodRecord[], ThreadRecord[]) Describe()
    {
        // A state machine is "async" when some stack it is in goes through an async method builder.
        var isBuilder = _methods.Select(m => m.FullName.Contains("MethodBuilder", StringComparison.Ordinal)
            || m.FullName.Contains("AsyncStateMachineBox", StringComparison.Ordinal)).ToArray();
        var underBuilder = new bool[_parents.Count];
        var isAsync = new bool[_methods.Count];
        for (var n = 0; n < _parents.Count; n++)
        {
            var p = _parents[n];
            underBuilder[n] = isBuilder[_nodeMethods[n]] || (p >= 0 && underBuilder[p]);
            if (underBuilder[n]) isAsync[_nodeMethods[n]] = true;
        }

        var methods = _methods.Select((m, i) =>
        {
            if (i <= CpuData.TruncatedMethod) return new MethodRecord(m.FullName, "", "", m.FullName, "", null, 0, default, true);
            var (name, type, ns) = MethodNames.Friendly(m.FullName, isAsync[i]);
            return new MethodRecord(name, type, ns, m.FullName, m.Module, m.ModulePath, m.Token, m.PdbGuid, MethodNames.IsFrameworkModule(m.Module));
        }).ToArray();

        var keys = _methods.Select(m => MethodNames.Key(m.FullName)).ToArray();
        var threads = _threadList.Select(t =>
        {
            bool pool = false, ui = false, uiHint = false, main = false;
            var seen = new HashSet<int>();
            foreach (var leaf in t.Leaves)
                for (var n = leaf; n >= 0 && seen.Add(n); n = _parents[n])
                {
                    var k = keys[_nodeMethods[n]];
                    pool |= k.StartsWith("System.Threading.PortableThreadPool+WorkerThread.", StringComparison.Ordinal);
                    ui |= k is "System.Windows.Threading.Dispatcher.Run" or "System.Windows.Threading.Dispatcher.PushFrame"
                        or "System.Windows.Threading.Dispatcher.PushFrameImpl" or "System.Windows.Application.Run"
                        or "System.Windows.Application.RunInternal" or "System.Windows.Application.RunDispatcher"
                        or "System.Windows.Forms.Application.Run" or "System.Windows.Forms.Application+ThreadContext.RunMessageLoop";
                    uiHint |= k.StartsWith("MS.Win32.HwndSubclass.", StringComparison.Ordinal) || k.Contains("DispatcherOperation", StringComparison.Ordinal);
                    main |= k.EndsWith(".Main", StringComparison.Ordinal) || k.EndsWith(".<Main>$", StringComparison.Ordinal) || k.EndsWith(".<Main>", StringComparison.Ordinal);
                }
            var confidence = ui ? "high" : uiHint && main ? "medium" : null;
            var role = confidence is not null ? "UI thread" : main ? "Main thread" : pool ? "Thread pool worker" : "Thread";
            return new ThreadRecord(t.Id, confidence is not null, confidence, pool, main, role, t.First / 1000.0, t.Last / 1000.0, t.Count);
        }).ToArray();
        return (methods, threads);
    }
}

using System.Globalization;

namespace ProfilerHost.Core.Analysis.Events;

/// <summary>Event ids of Microsoft-Windows-DotNETRuntime. Ids are stable across runtime versions; names are not.</summary>
public static class ClrEventIds
{
    public const int GcStart = 1, GcEnd = 2, RestartEeEnd = 3, GcHeapStats = 4, SuspendEeBegin = 9, AllocationTick = 10,
        PoolThreadStart = 50, PoolThreadStop = 51, PoolAdjustment = 55, PoolThreadWait = 57,
        ExceptionThrown = 80, ContentionStart = 81, ContentionStop = 91,
        PerHeapHistory = 204, GlobalHeapHistory = 205, AllocationSampled = 303;
}

/// <summary>Where an event happened: a node of the stack trie and the IL offset in the first user frame.</summary>
public readonly record struct EventStack(int Node, int SiteIl)
{
    public static readonly EventStack None = new(-1, -1);
}

/// <summary>Sizes of one generation from GCPerHeapHistory, one heap.</summary>
public readonly record struct GenerationData(int Generation, long SizeBefore, long SizeAfter, long Fragmentation);

/// <summary>
/// Turns runtime events (time order) into an <see cref="EventCache"/>. It reads fields by name and treats every field
/// as optional, and it knows nothing about TraceEvent, so tests can feed it by hand.
/// </summary>
public sealed class EventsBuilder
{
    public const int MaxExceptions = 100_000, MaxContentions = 100_000, MaxAllocations = 300_000;
    private const int MaxStrings = 20_000, MaxList = 20_000, MaxSlowJit = 50;
    /// <summary>The mean distance between two AllocationSampled events, in bytes (runtime constant).</summary>
    public const double SamplingMeanBytes = 102_400;

    private readonly EventHeader _h = new();
    private readonly Dictionary<string, int> _strings = new(StringComparer.Ordinal);
    private readonly List<ExceptionRecord> _exceptions = [];
    private readonly List<ContentionRecord> _contentions = [];
    private readonly List<AllocationRecord> _sampled = [], _ticks = [];
    private long _sampledTotal, _tickTotal;

    // GC state
    // Keyed by thread: the sample profiler suspends the runtime too (every millisecond), and its restart can be
    // logged after the GC thread has already asked for its own suspension.
    private readonly Dictionary<int, double> _suspended = [];
    private readonly List<GcRecord> _open = [];
    private long _startedInSuspension = -1;
    private GcRecord? _ended; // GCHeapStats of a blocking GC is logged after its GCEnd

    private readonly Dictionary<int, (double Start, EventStack Stack, long Owner)> _contending = [];
    private readonly Dictionary<(int Thread, long Method), double> _jitting = [];
    private readonly List<(double Start, int Index)> _loading = [];
    private readonly Dictionary<long, string> _modules = [];
    private readonly List<(double T, long Module)> _mains = [];
    private readonly Dictionary<string, CounterSeries> _counters = new(StringComparer.Ordinal);

    private static long? Number(Func<string, object?> field, string name)
    {
        var value = field(name);
        if (value is null) return null;
        try
        {
            return value switch
            {
                string s => long.TryParse(s, NumberStyles.Integer, CultureInfo.InvariantCulture, out var n) ? n : null,
                ulong u => unchecked((long)u),
                _ => Convert.ToInt64(value, CultureInfo.InvariantCulture),
            };
        }
        catch (Exception e) when (e is InvalidCastException or FormatException or OverflowException) { return null; }
    }

    private int Intern(string? text, int max = 200)
    {
        var s = text ?? "";
        if (s.Length > max) s = s[..(max - 1)] + "…";
        if (_strings.TryGetValue(s, out var id)) return id;
        if (_h.Strings.Count >= MaxStrings) return -1;
        _strings[s] = id = _h.Strings.Count;
        _h.Strings.Add(s);
        return id;
    }

    /// <summary>One event of the runtime provider.</summary>
    public void Runtime(int id, double t, int thread, Func<string, object?> field, EventStack stack)
    {
        switch (id)
        {
            case ClrEventIds.SuspendEeBegin:
                // 1 = SuspendForGC, 6 = SuspendForGCPrep. Other suspensions (debugger, code pitching) are not GC pauses.
                if (Number(field, "Reason") is null or 1 or 6)
                {
                    _suspended[thread] = t;
                    _startedInSuspension = -1;
                }
                break;
            case ClrEventIds.RestartEeEnd: EndSuspension(t, thread); break;
            case ClrEventIds.GcStart: GcStart(t, field); break;
            case ClrEventIds.GcEnd: GcEnd(t, field); break;
            case ClrEventIds.GcHeapStats: HeapStats(field); break;
            case ClrEventIds.GlobalHeapHistory:
                if (_open.Count > 0 && Number(field, "GlobalMechanisms") is { } mechanisms) _open[^1].Compacting = (mechanisms & 2) != 0;
                break;
            case ClrEventIds.AllocationTick: AllocationTick(t, thread, field, stack); break;
            case ClrEventIds.AllocationSampled: AllocationSampled(t, thread, field, stack); break;
            case ClrEventIds.ExceptionThrown:
                _h.ExceptionTotal++;
                if (_exceptions.Count >= MaxExceptions) { _h.Capped = true; break; }
                _exceptions.Add(new()
                {
                    TimeMs = t, ThreadId = thread, Node = stack.Node, SiteIl = stack.SiteIl,
                    Type = Intern(field("ExceptionType") as string ?? "?"),
                    Message = Intern(field("ExceptionMessage") as string),
                });
                break;
            case ClrEventIds.ContentionStart:
                if (Number(field, "ContentionFlags") is null or 0) _contending[thread] = (t, stack, Number(field, "LockOwnerThreadID") ?? 0);
                break;
            case ClrEventIds.ContentionStop: ContentionStop(t, thread, field); break;
            case ClrEventIds.PoolAdjustment:
                if (Number(field, "NewWorkerThreadCount") is { } count && _h.PoolAdjustments.Count < MaxList)
                    _h.PoolAdjustments.Add(new(t, (int)count, (int)(Number(field, "Reason") ?? -1)));
                break;
            case ClrEventIds.PoolThreadStart or ClrEventIds.PoolThreadStop or ClrEventIds.PoolThreadWait:
                if (Number(field, "ActiveWorkerThreadCount") is { } active && _h.PoolActive.Count < MaxList
                    && (_h.PoolActive.Count == 0 || _h.PoolActive[^1].Active != active))
                    _h.PoolActive.Add(new(t, (int)active));
                break;
        }
    }

    private void GcStart(double t, Func<string, object?> field)
    {
        var gc = new GcRecord
        {
            Index = Number(field, "Count") ?? _h.Gcs.Count + 1,
            Generation = (int)Math.Clamp(Number(field, "Depth") ?? 0, 0, 2),
            Reason = ReasonName(Number(field, "Reason")),
            Type = Number(field, "Type") switch { 1 => "background", 2 => "foreground", _ => "blocking" },
            StartMs = t,
        };
        if (_h.Gcs.Count >= MaxList) { _h.Capped = true; return; }
        _h.Gcs.Add(gc);
        _open.Add(gc);
        _startedInSuspension = gc.Index;
    }

    private void GcEnd(double t, Func<string, object?> field)
    {
        var index = Number(field, "Count");
        var i = index is null ? _open.Count - 1 : _open.FindLastIndex(g => g.Index == index);
        if (i < 0) return;
        _open[i].DurationMs = t - _open[i].StartMs;
        _ended = _open[i];
        _open.RemoveAt(i);
    }

    private void EndSuspension(double t, int thread)
    {
        if (!_suspended.Remove(thread, out var from)) return;
        // The pause belongs to the GC that started while the app was stopped, else to the background GC that is running.
        var owner = _startedInSuspension >= 0 ? _startedInSuspension : _open.LastOrDefault(g => g.Type == "background")?.Index ?? -1;
        if (_h.Pauses.Count < MaxList) _h.Pauses.Add(new(from, t - from, owner));
        if (owner < 0) return;
        for (var i = _h.Gcs.Count - 1; i >= 0; i--)
            if (_h.Gcs[i].Index == owner)
            {
                _h.Gcs[i].PauseMs += t - from;
                break;
            }
    }

    private void HeapStats(Func<string, object?> field)
    {
        if ((_ended ?? _open.LastOrDefault()) is not { } gc) return;
        _ended = null;
        var sizes = new long[5];
        long promoted = 0;
        var any = false;
        for (var i = 0; i < 5; i++)
        {
            if (Number(field, "GenerationSize" + i) is { } size) (sizes[i], any) = (size, true);
            promoted += Number(field, "TotalPromotedSize" + i) ?? 0;
        }
        if (!any) return;
        gc.SizeAfter = sizes;
        gc.HeapAfterBytes = sizes.Sum();
        gc.PromotedBytes = promoted;
    }

    /// <summary>Per-heap sizes (summed over heaps) of the GC that is running.</summary>
    public void HeapHistory(IEnumerable<GenerationData> generations)
    {
        if (_open.Count == 0) return;
        var gc = _open[^1];
        foreach (var g in generations)
        {
            if (g.Generation is < 0 or > 4) continue;
            (gc.SizeBefore ??= new long[5])[g.Generation] += g.SizeBefore;
            (gc.Fragmentation ??= new long[5])[g.Generation] += g.Fragmentation;
        }
        gc.HeapBeforeBytes = gc.SizeBefore?.Sum();
    }

    private static string ReasonName(long? reason) => reason switch
    {
        0 => "AllocSmall", 1 => "Induced", 2 => "LowMemory", 3 => "Empty", 4 => "AllocLarge", 5 => "OutOfSpaceSOH",
        6 => "OutOfSpaceLOH", 7 => "InducedNotForced", 8 => "Internal", 9 => "InducedLowMemory",
        10 => "InducedCompacting", 11 => "LowMemoryHost", 12 => "PMFullGC", 13 => "LowMemoryHostBlocking",
        null => "Unknown", _ => "Reason" + reason,
    };

    private void AllocationTick(double t, int thread, Func<string, object?> field, EventStack stack)
    {
        var amount = Number(field, "AllocationAmount64") ?? Number(field, "AllocationAmount");
        if (amount is not > 0) return;
        var size = Number(field, "ObjectSize") ?? 0;
        _tickTotal++;
        Add(_ticks, new()
        {
            TimeMs = t, ThreadId = thread, Node = stack.Node, Type = Intern(field("TypeName") as string ?? "?", 300),
            Bytes = amount.Value, Count = size > 0 ? (double)amount.Value / size : double.NaN, ObjectSize = size,
            Large = (byte)(Number(field, "AllocationKind") == 1 ? 1 : 0),
        });
    }

    private void AllocationSampled(double t, int thread, Func<string, object?> field, EventStack stack)
    {
        if (Number(field, "ObjectSize") is not { } size || size <= 0) return;
        // Every allocated byte is sampled with probability 1/mean: an object of `size` bytes is seen with probability p.
        var p = 1 - Math.Pow(1 - 1 / SamplingMeanBytes, size);
        _sampledTotal++;
        Add(_sampled, new()
        {
            TimeMs = t, ThreadId = thread, Node = stack.Node, Type = Intern(field("TypeName") as string ?? "?", 300),
            Bytes = size / p, Count = 1 / p, ObjectSize = size,
            Large = (byte)(Number(field, "AllocationKind") == 1 ? 1 : 0),
        });
    }

    private void Add(List<AllocationRecord> list, AllocationRecord record)
    {
        if (list.Count >= MaxAllocations) { _h.Capped = true; return; }
        list.Add(record);
    }

    private void ContentionStop(double t, int thread, Func<string, object?> field)
    {
        if (Number(field, "ContentionFlags") is not (null or 0)) return;
        if (!_contending.Remove(thread, out var start)) return;
        _h.ContentionTotal++;
        if (_contentions.Count >= MaxContentions) { _h.Capped = true; return; }
        var ns = field("DurationNs") is { } raw && raw is IConvertible c ? c.ToDouble(CultureInfo.InvariantCulture) : (double?)null;
        _contentions.Add(new()
        {
            StartMs = start.Start, DurationMs = ns is > 0 ? ns.Value / 1e6 : t - start.Start, ThreadId = thread,
            OwnerThreadId = (int)Math.Clamp(start.Owner, 0, int.MaxValue), Node = start.Stack.Node, SiteIl = start.Stack.SiteIl,
        });
    }

    public void JitStarted(double t, int thread, long methodId)
    {
        _h.JitStarted++;
        _jitting[(thread, methodId)] = t;
    }

    /// <summary>A method body became available while recording.</summary>
    public void MethodLoaded(double t, int thread, long methodId, bool jitted, string typeName, string method, long moduleId)
    {
        if (jitted) _h.JittedMethods++;
        // Which assembly a method is in is only known once the module events (rundown) have been read.
        if (method is "Main" or "<Main>$" && _mains.Count < 100) _mains.Add((t, moduleId));
        if (!jitted || !_jitting.Remove((thread, methodId), out var start)) return;
        var duration = t - start;
        _h.JitTimed++;
        _h.JitTotalMs += duration;
        if (_h.SlowestJit.Count < MaxSlowJit || duration > _h.SlowestJit[^1].DurationMs)
        {
            var at = _h.SlowestJit.FindIndex(j => j.DurationMs < duration);
            _h.SlowestJit.Insert(at < 0 ? _h.SlowestJit.Count : at, new(typeName + "." + method, moduleId.ToString(CultureInfo.InvariantCulture), start, duration));
            if (_h.SlowestJit.Count > MaxSlowJit) _h.SlowestJit.RemoveAt(MaxSlowJit);
        }
    }

    public void Module(long moduleId, string ilPath)
    {
        var name = ilPath.Replace('\\', '/');
        name = name[(name.LastIndexOf('/') + 1)..];
        if (name.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) || name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) name = name[..^4];
        if (name.Length > 0) _modules[moduleId] = name;
    }

    private void ResolveModules()
    {
        string Name(long id) => _modules.GetValueOrDefault(id, "?");
        for (var i = 0; i < _h.SlowestJit.Count; i++)
            _h.SlowestJit[i] = _h.SlowestJit[i] with { Module = Name(long.Parse(_h.SlowestJit[i].Module, CultureInfo.InvariantCulture)) };
        foreach (var (t, id) in _mains)
            if (_modules.TryGetValue(id, out var module) && !Cpu.MethodNames.IsFrameworkModule(module))
            {
                _h.TimeToMainMs = t;
                break;
            }
    }

    /// <summary>The runtime used ReadyToRun (precompiled) code for a method.</summary>
    public void Precompiled() => _h.PrecompiledMethods++;

    public void AssemblyLoadStarted(double t, string name)
    {
        if (_h.Assemblies.Count >= MaxList) return;
        _loading.Add((t, _h.Assemblies.Count));
        _h.Assemblies.Add(new(name, t, null));
    }

    public void AssemblyLoadStopped(double t, string name)
    {
        var i = _loading.FindLastIndex(l => _h.Assemblies[l.Index].Name == name);
        if (i < 0) return;
        var (start, index) = _loading[i];
        _h.Assemblies[index] = _h.Assemblies[index] with { DurationMs = t - start };
        _loading.RemoveAt(i);
    }

    /// <summary>One System.Runtime EventCounter payload. Names, texts and units are taken from the runtime.</summary>
    public void Counter(double t, IDictionary<string, object> payload)
    {
        object? Get(string key) => payload.TryGetValue(key, out var v) ? v : null;
        if (Get("Name") is not string name || (Get("Increment") ?? Get("Mean")) is not IConvertible raw) return;
        var value = raw.ToDouble(CultureInfo.InvariantCulture);
        if (!double.IsFinite(value)) return;
        var seconds = Get("IntervalSec") is IConvertible i ? i.ToDouble(CultureInfo.InvariantCulture) : 1;
        var units = Get("DisplayUnits") as string ?? "";
        if (units == "MB") (value, units) = (value * 1_000_000, "bytes");
        if (!_counters.TryGetValue(name, out var series))
        {
            if (_counters.Count >= 100) return;
            _counters[name] = series = new()
            {
                Name = name, DisplayName = Get("DisplayName") as string ?? name, Units = units,
                IsRate = Get("Increment") is not null && Get("Mean") is null,
            };
        }
        if (series.Points.Count < 4000) series.Points.Add(new(t, value, seconds > 0 ? seconds : 1));
    }

    /// <summary>A wait that never ended (deadlock, or recording stopped during it) is counted up to the end of the trace.</summary>
    private void CloseOpenContentions(double endMs)
    {
        foreach (var (thread, start) in _contending)
        {
            if (endMs <= start.Start) continue;
            _h.ContentionTotal++;
            if (_contentions.Count >= MaxContentions) { _h.Capped = true; break; }
            _contentions.Add(new()
            {
                StartMs = start.Start, DurationMs = endMs - start.Start, ThreadId = thread,
                OwnerThreadId = (int)Math.Clamp(start.Owner, 0, int.MaxValue), Node = start.Stack.Node, SiteIl = start.Stack.SiteIl,
            });
        }
        _contending.Clear();
    }

    /// <param name="endMs">Length of the trace; null when events were lost (a missing stop event would look like an endless wait).</param>
    public EventCache Build(double buildMs, double? endMs = null)
    {
        if (endMs is { } end) CloseOpenContentions(end);
        ResolveModules();
        var sampled = _sampled.Count > 0;
        _h.AllocationSource = sampled ? "allocationSampled" : _ticks.Count > 0 ? "allocationTick" : "none";
        _h.AllocationTotal = sampled ? _sampledTotal : _tickTotal;
        _h.Counters = [.. _counters.Values.OrderBy(c => c.Name, StringComparer.Ordinal)];
        _h.BuildMs = buildMs;
        return new()
        {
            Header = _h,
            Exceptions = [.. _exceptions],
            Contentions = [.. _contentions.OrderBy(c => c.StartMs)],
            Allocations = [.. sampled ? _sampled : _ticks],
        };
    }
}

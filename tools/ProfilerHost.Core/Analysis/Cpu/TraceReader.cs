using System.Diagnostics;
using Microsoft.Diagnostics.Tracing;
using Microsoft.Diagnostics.Tracing.Etlx;
using Microsoft.Diagnostics.Tracing.Parsers;
using Microsoft.Diagnostics.Tracing.Parsers.Clr;
using ProfilerHost.Core.Analysis.Events;
using ProfilerHost.Core.Capture;

namespace ProfilerHost.Core.Analysis.Cpu;

public sealed record AnalyzeProgress(string Phase, double? Percent, long EventsRead);

/// <summary>
/// trace.nettrace → cpu.kca. Uses TraceLog (the only public way to the EventPipe stacks): it converts to an `.etlx`
/// file and reads that memory-mapped. The `.etlx` is about ten times the trace and is deleted afterwards.
/// Measured numbers: docs/profiler/STATE.md, Agent 03.
/// </summary>
public static class TraceReader
{
    private sealed record Code(ulong Start, ulong End, int[] Il, int[] Native);

    public static void Build(string trace, string cache, string eventCache, Action<AnalyzeProgress>? progress, CancellationToken ct)
    {
        var clock = Stopwatch.StartNew();
        var etlx = cache + ".etlx";
        long read = 0, reported = -1000;
        void Report(string phase, double? percent, bool force = false)
        {
            if (!force && clock.ElapsedMilliseconds - reported < 500) return;
            reported = clock.ElapsedMilliseconds;
            progress?.Invoke(new(phase, percent is { } p ? Math.Round(Math.Clamp(p, 0, 100), 1) : null, read));
        }

        try
        {
            ct.ThrowIfCancellationRequested();
            Report("converting", null, true);
            // TraceLog cannot be interrupted here; cancellation takes effect when the conversion returns.
            TraceLog.CreateFromEventPipeDataFile(trace, etlx, new TraceLogOptions { ContinueOnError = true });
            ct.ThrowIfCancellationRequested();
            // TraceLog consumes the method and IL-map events itself and does not expose them: a second, streaming read.
            // The same read collects what needs no stack: JIT, assembly loads and counters.
            var events = new EventsBuilder();
            var codes = ReadCodeVersions(trace, events, ct);
            var codeStarts = codes.Keys.ToArray();
            using var log = new TraceLog(etlx);
            var total = Math.Max(1, (long)log.EventCount);

            var builder = new CpuCacheBuilder();
            var stacks = new Dictionary<CallStackIndex, (StackRef Stack, int Il)>();
            var methods = new Dictionary<CodeAddressIndex, int>();
            var frames = new List<int>(128);
            var sites = new Dictionary<CallStackIndex, int>();
            foreach (var e in log.Events)
            {
                if ((++read & 0x3FFF) == 0)
                {
                    ct.ThrowIfCancellationRequested();
                    Report("readingSamples", 100.0 * read / total);
                }
                if (e.ProviderName == CaptureProfiles.Runtime)
                {
                    Runtime(e);
                    continue;
                }
                if (e.ProviderName != CaptureProfiles.SampleProfiler) continue;
                var index = e.CallStackIndex();
                if (index == CallStackIndex.Invalid) continue;
                var stack = Intern(e, index);
                // ClrThreadSampleType: 0 = error, 1 = external, 2 = managed.
                var external = e.PayloadValue(0)?.ToString() is not ("Managed" or "2");
                builder.Add(e.ThreadID, e.TimeStampRelativeMSec, external, stack.Stack, stack.Il);
            }

            ct.ThrowIfCancellationRequested();
            Report("writing", null, true);
            using var process = Process.GetCurrentProcess();
            events.Build(clock.Elapsed.TotalMilliseconds, log.EventsLost == 0 ? log.SessionDuration.TotalMilliseconds : null).Write(eventCache);
            builder.Write(cache, log.SessionDuration.TotalMilliseconds, log.EventsLost, clock.Elapsed.TotalMilliseconds, process.PeakWorkingSet64);

            (StackRef Stack, int Il) Intern(TraceEvent e, CallStackIndex index)
            {
                if (stacks.TryGetValue(index, out var stack)) return stack;
                frames.Clear();
                var il = -1;
                var polled = false;
                for (var s = e.CallStack(); s != null; s = s.Caller)
                {
                    var address = s.CodeAddress;
                    if (!methods.TryGetValue(address.CodeAddressIndex, out var id))
                        methods[address.CodeAddressIndex] = id = builder.Method(Raw(address));
                    // The runtime's GC-poll helper (managed since .NET 11) is where a thread stops to be sampled, not work
                    // of its own: the time belongs to the method that polled.
                    if (frames.Count == 0 && builder.IsGcPoll(id)) { polled = true; continue; }
                    // After a skipped helper the address is a return address: step back into the calling instruction.
                    if (frames.Count == 0) il = IlOffset(address.Address - (polled ? 1UL : 0));
                    frames.Add(id);
                }
                return stacks[index] = (builder.Stack(frames), il);
            }

            // For events the interesting IL offset is that of the first user frame (the `throw`, the `lock`).
            EventStack Site(TraceEvent e)
            {
                var index = e.CallStackIndex();
                if (index == CallStackIndex.Invalid) return EventStack.None;
                var (stack, _) = Intern(e, index);
                if (!sites.TryGetValue(index, out var il))
                {
                    il = -1;
                    for (var s = e.CallStack(); s != null; s = s.Caller)
                    {
                        var module = (s.CodeAddress.Method?.MethodModuleFile ?? s.CodeAddress.ModuleFile)?.Name;
                        if (module is null || MethodNames.IsFrameworkModule(module)) continue;
                        // A return address points after the call: step back into the calling instruction.
                        il = IlOffset(s.CodeAddress.Address - 1);
                        break;
                    }
                    sites[index] = il;
                }
                return new(stack.Node, il);
            }

            void Runtime(TraceEvent e)
            {
                var id = (int)e.ID;
                switch (id)
                {
                    case ClrEventIds.PerHeapHistory when e is GCPerHeapHistoryTraceData history:
                        events.HeapHistory(Generations(history));
                        return;
                    case ClrEventIds.AllocationSampled:
                        // TraceEvent has no parser for this event (.NET 10): read the fields by hand.
                        var fields = AllocationSampledFields(e.EventData(), e.PointerSize);
                        events.Runtime(id, e.TimeStampRelativeMSec, e.ThreadID, n => fields.GetValueOrDefault(n), Site(e));
                        return;
                }
                var stack = id is ClrEventIds.ExceptionThrown or ClrEventIds.ContentionStart or ClrEventIds.AllocationTick ? Site(e) : EventStack.None;
                events.Runtime(id, e.TimeStampRelativeMSec, e.ThreadID, name => e.PayloadByName(name), stack);
            }

            int IlOffset(ulong address)
            {
                var i = Array.BinarySearch(codeStarts, address);
                if (i < 0) i = ~i - 1;
                if (i < 0) return -1;
                var code = codes[codeStarts[i]];
                if (address >= code.End) return -1;
                var offset = (long)(address - code.Start);
                int best = -1, bestNative = -1;
                for (var k = 0; k < code.Il.Length; k++) // negative IL offsets are prolog / epilog / unmapped
                    if (code.Native[k] <= offset && code.Native[k] >= bestNative && code.Il[k] >= 0)
                        (best, bestNative) = (code.Il[k], code.Native[k]);
                return best;
            }
        }
        finally
        {
            try { File.Delete(etlx); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* still mapped: removed with the session */ }
        }
    }

    /// <summary>
    /// Start address → IL map of every JIT-compiled method body. Only the rundown carries these, and a map can come
    /// before its method event: both are collected per method id and paired in order (tiered compilation makes several
    /// bodies per method). Precompiled (ReadyToRun) code has no map.
    /// </summary>
    private static IEnumerable<GenerationData> Generations(GCPerHeapHistoryTraceData history)
    {
        var list = new List<GenerationData>(5);
        for (var g = 0; g < 5; g++)
        {
            try
            {
                var data = history.GenData((Gens)g);
                list.Add(new(g, data.SizeBefore, data.SizeAfter, data.Fragmentation));
            }
            // Older runtimes have fewer generations in this event.
            catch (Exception e) when (e is ArgumentException or IndexOutOfRangeException or InvalidOperationException) { break; }
        }
        return list;
    }

    /// <summary>AllocationKind u32, ClrInstanceID u16, TypeID ptr, TypeName utf-16z, Address ptr, ObjectSize u64.</summary>
    public static Dictionary<string, object> AllocationSampledFields(byte[] data, int pointerSize)
    {
        var fields = new Dictionary<string, object>(StringComparer.Ordinal);
        var at = 4 + 2 + pointerSize;
        if (data.Length < at) return fields;
        fields["AllocationKind"] = BitConverter.ToUInt32(data, 0);
        var end = at;
        while (end + 1 < data.Length && (data[end] | data[end + 1]) != 0) end += 2;
        fields["TypeName"] = System.Text.Encoding.Unicode.GetString(data, at, Math.Min(end, data.Length) - at);
        var size = end + 2 + pointerSize;
        if (data.Length >= size + 8) fields["ObjectSize"] = BitConverter.ToUInt64(data, size);
        return fields;
    }

    private static SortedDictionary<ulong, Code> ReadCodeVersions(string trace, EventsBuilder events, CancellationToken ct)
    {
        var bodies = new Dictionary<long, List<(ulong Start, ulong End)>>();
        var maps = new Dictionary<long, List<(int[] Il, int[] Native)>>();
        using var source = new EventPipeEventSource(trace);
        var rundown = new ClrRundownTraceEventParser(source);

        void Method(MethodLoadUnloadVerboseTraceData m)
        {
            ct.ThrowIfCancellationRequested();
            if (!m.IsJitted) return;
            if (!bodies.TryGetValue(m.MethodID, out var list)) bodies[m.MethodID] = list = [];
            list.Add((m.MethodStartAddress, m.MethodStartAddress + (ulong)m.MethodSize));
        }

        void Map(MethodILToNativeMapTraceData map)
        {
            var n = map.CountOfMapEntries;
            int[] il = new int[n], native = new int[n];
            for (var i = 0; i < n; i++) (il[i], native[i]) = (map.ILOffset(i), map.NativeOffset(i));
            if (!maps.TryGetValue(map.MethodID, out var list)) maps[map.MethodID] = list = [];
            list.Add((il, native));
        }

        void Loaded(MethodLoadUnloadVerboseTraceData m)
        {
            Method(m);
            events.MethodLoaded(m.TimeStampRelativeMSec, m.ThreadID, m.MethodID, m.IsJitted, m.MethodNamespace, m.MethodName, m.ModuleID);
        }

        source.Clr.MethodJittingStarted += m => events.JitStarted(m.TimeStampRelativeMSec, m.ThreadID, m.MethodID);
        source.Clr.All += e =>
        {
            // R2RGetEntryPoint: a non-zero entry point means precompiled code was found and no JIT was needed.
            if ((int)e.ID == 159 && e.PayloadByName("EntryPoint") is IConvertible entry && entry.ToInt64(null) != 0) events.Precompiled();
            if ((int)e.ID is not (290 or 291) || e.PayloadByName("AssemblyName") is not string name) return;
            if ((int)e.ID == 290) events.AssemblyLoadStarted(e.TimeStampRelativeMSec, name);
            else events.AssemblyLoadStopped(e.TimeStampRelativeMSec, name);
        };
        source.Dynamic.All += e =>
        {
            if (e.ProviderName != CaptureProfiles.Counters || e.EventName != "EventCounters") return;
            if (e.PayloadValue(0) is IDictionary<string, object> outer && outer.TryGetValue("Payload", out var inner)
                && inner is IDictionary<string, object> payload)
                events.Counter(e.TimeStampRelativeMSec, payload);
        };
        source.Clr.MethodLoadVerbose += Loaded;
        source.Clr.LoaderModuleLoad += m => events.Module(m.ModuleID, m.ModuleILPath);
        rundown.LoaderModuleDCStop += m => events.Module(m.ModuleID, m.ModuleILPath);
        source.Clr.MethodILToNativeMap += Map;
        rundown.MethodDCStopVerbose += Method;
        rundown.MethodILToNativeMapDCStop += Map;
        source.Process();

        var codes = new SortedDictionary<ulong, Code>();
        foreach (var (id, list) in bodies)
            if (maps.TryGetValue(id, out var m))
                for (var i = 0; i < Math.Min(list.Count, m.Count); i++)
                    codes[list[i].Start] = new Code(list[i].Start, list[i].End, m[i].Il, m[i].Native);
        return codes;
    }

    private static RawMethod Raw(TraceCodeAddress address)
    {
        var method = address.Method;
        var module = method?.MethodModuleFile ?? address.ModuleFile;
        var name = module?.Name ?? "?";
        if (method is null || string.IsNullOrEmpty(method.FullMethodName))
            return new($"{name}!<unknown method>", name);
        var path = module?.FilePath;
        return new(method.FullMethodName, name, string.IsNullOrEmpty(path) ? null : path, method.MethodToken, module?.PdbSignature ?? default);
    }
}

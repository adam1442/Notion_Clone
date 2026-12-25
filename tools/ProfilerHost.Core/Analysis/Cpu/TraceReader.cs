using System.Diagnostics;
using Microsoft.Diagnostics.Tracing;
using Microsoft.Diagnostics.Tracing.Etlx;
using Microsoft.Diagnostics.Tracing.Parsers;
using Microsoft.Diagnostics.Tracing.Parsers.Clr;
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

    public static void Build(string trace, string cache, Action<AnalyzeProgress>? progress, CancellationToken ct)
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
            var codes = ReadCodeVersions(trace, ct);
            var codeStarts = codes.Keys.ToArray();
            using var log = new TraceLog(etlx);
            var total = Math.Max(1, (long)log.EventCount);

            var builder = new CpuCacheBuilder();
            var stacks = new Dictionary<CallStackIndex, (StackRef Stack, int Il)>();
            var methods = new Dictionary<CodeAddressIndex, int>();
            var frames = new List<int>(128);
            foreach (var e in log.Events)
            {
                if ((++read & 0x3FFF) == 0)
                {
                    ct.ThrowIfCancellationRequested();
                    Report("readingSamples", 100.0 * read / total);
                }
                if (e.ProviderName != CaptureProfiles.SampleProfiler) continue;
                var index = e.CallStackIndex();
                if (index == CallStackIndex.Invalid) continue;
                if (!stacks.TryGetValue(index, out var stack))
                {
                    frames.Clear();
                    var il = -1;
                    for (var s = e.CallStack(); s != null; s = s.Caller)
                    {
                        var address = s.CodeAddress;
                        if (!methods.TryGetValue(address.CodeAddressIndex, out var id))
                            methods[address.CodeAddressIndex] = id = builder.Method(Raw(address));
                        if (frames.Count == 0) il = IlOffset(address.Address);
                        frames.Add(id);
                    }
                    stacks[index] = stack = (builder.Stack(frames), il);
                }
                // ClrThreadSampleType: 0 = error, 1 = external, 2 = managed.
                var external = e.PayloadValue(0)?.ToString() is not ("Managed" or "2");
                builder.Add(e.ThreadID, e.TimeStampRelativeMSec, external, stack.Stack, stack.Il);
            }

            ct.ThrowIfCancellationRequested();
            Report("writing", null, true);
            using var process = Process.GetCurrentProcess();
            builder.Write(cache, log.SessionDuration.TotalMilliseconds, log.EventsLost, clock.Elapsed.TotalMilliseconds, process.PeakWorkingSet64);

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
    private static SortedDictionary<ulong, Code> ReadCodeVersions(string trace, CancellationToken ct)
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

        source.Clr.MethodLoadVerbose += Method;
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

using System.Diagnostics.Tracing;
using Microsoft.Diagnostics.NETCore.Client;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Capture;

/// <summary>Keyword masks of Microsoft-Windows-DotNETRuntime, from dotnet/runtime `src/coreclr/vm/ClrEtwAll.man`.</summary>
public static class RuntimeKeywords
{
    public const long GC = 0x1;
    public const long GCHandle = 0x2;
    public const long AssemblyLoader = 0x4;
    public const long Loader = 0x8;
    public const long Jit = 0x10;
    public const long NGen = 0x20;
    public const long Contention = 0x4000;
    public const long Exception = 0x8000;
    public const long Threading = 0x10000;
    public const long JittedMethodILToNativeMap = 0x20000;
    public const long Type = 0x80000;
    public const long GCHeapSurvivalAndMovement = 0x400000;
    public const long Stack = 0x40000000;
    public const long Compilation = 0x1000000000;
    public const long CompilationDiagnostic = 0x2000000000; // R2RGetEntryPoint: was precompiled code used?
    public const long WaitHandle = 0x40000000000;       // events exist since .NET 9
    public const long AllocationSampling = 0x80000000000; // AllocationSampled (event 303), .NET 10+
}

public sealed record ProviderSpec(string Name, EventLevel Level, long Keywords, IReadOnlyDictionary<string, string>? Arguments = null)
{
    public EventPipeProvider ToEventPipe() =>
        new(Name, Level, Keywords, Arguments?.ToDictionary(p => p.Key, p => p.Value));

    /// <summary>`Name:0xKeywords:Level[:k=v]`, the format of DOTNET_EventPipeConfig.</summary>
    public string ToConfigString() =>
        $"{Name}:0x{Keywords:X}:{(int)Level}" + (Arguments is null ? "" : ":" + string.Join(';', Arguments.Select(p => $"{p.Key}={p.Value}")));
}

public sealed record CaptureOptions(int RuntimeMajor = 10, int CounterIntervalSeconds = 1, bool NetworkEvents = false, bool GcSurvival = false);

public sealed record CaptureProfile(string Id, IReadOnlyList<ProviderSpec> Providers, bool Rundown);

/// <summary>What each capture profile enables. Documented in docs/profiler/CAPTURE.md (keep both in step).</summary>
public static class CaptureProfiles
{
    public const string SampleProfiler = "Microsoft-DotNETCore-SampleProfiler";
    public const string Runtime = "Microsoft-Windows-DotNETRuntime";
    public const string Counters = "System.Runtime";

    public static readonly string[] Ids = ["quick", "cpu", "memory", "startup", "full"];

    private static readonly string[] Network = ["System.Net.Http", "System.Net.NameResolution", "System.Net.Security", "System.Net.Sockets"];

    public static ProviderSpec CounterProvider(int intervalSeconds) =>
        new(Counters, EventLevel.Informational, -1, new Dictionary<string, string> { ["EventCounterIntervalSec"] = Math.Clamp(intervalSeconds, 1, 60).ToString() });

    /// <summary>Picks a profile for the wizard goals of RecordingSettings.</summary>
    public static string FromGoals(IReadOnlyList<string>? goals)
    {
        var g = goals ?? [];
        if (g.Contains("startup")) return "startup";
        var cpu = g.Contains("cpu");
        var memory = g.Contains("memory");
        return (cpu, memory) switch { (true, true) => "full", (true, false) => "cpu", (false, true) => "memory", _ => "quick" };
    }

    public static CaptureProfile Get(string id, CaptureOptions options)
    {
        var sampling = new ProviderSpec(SampleProfiler, EventLevel.Informational, 0x0000F00000000000);
        // .NET 10+ has randomized allocation sampling (Informational); older runtimes only have AllocationTick (GC keyword, Verbose).
        var newAllocations = options.RuntimeMajor >= 10;
        var waitHandle = options.RuntimeMajor >= 9 ? RuntimeKeywords.WaitHandle : 0;
        const long Basic = RuntimeKeywords.GC | RuntimeKeywords.Exception | RuntimeKeywords.Stack
            // Cheap, and without it the Lock waits page stays empty while freezes report a lock.
            | RuntimeKeywords.Contention;
        const long Symbols = RuntimeKeywords.Loader | RuntimeKeywords.Jit | RuntimeKeywords.NGen | RuntimeKeywords.JittedMethodILToNativeMap;
        const long Waits = RuntimeKeywords.Contention | RuntimeKeywords.Threading;
        var survival = options.GcSurvival ? RuntimeKeywords.GCHeapSurvivalAndMovement : 0;
        var memoryLevel = newAllocations ? EventLevel.Informational : EventLevel.Verbose;
        var memoryKeywords = Basic | RuntimeKeywords.GCHandle | RuntimeKeywords.Type | survival
            | (newAllocations ? RuntimeKeywords.AllocationSampling : 0);
        const long Startup = Basic | Symbols | RuntimeKeywords.AssemblyLoader | RuntimeKeywords.Compilation
            | RuntimeKeywords.CompilationDiagnostic;

        var (runtime, sample) = id switch
        {
            "quick" => (new ProviderSpec(Runtime, EventLevel.Informational, Basic), true),
            "cpu" => (new ProviderSpec(Runtime, EventLevel.Informational, Basic | Symbols | Waits), true),
            "memory" => (new ProviderSpec(Runtime, memoryLevel, memoryKeywords), false),
            // Verbose: MethodJittingStarted and the loader details are Verbose events.
            "startup" => (new ProviderSpec(Runtime, EventLevel.Verbose, Startup), true),
            "full" => (new ProviderSpec(Runtime, EventLevel.Verbose, Startup | Waits | memoryKeywords | waitHandle), true),
            _ => throw new ProtocolException("E_BAD_REQUEST", $"Unknown capture profile '{id}'."),
        };

        var providers = new List<ProviderSpec>();
        if (sample) providers.Add(sampling);
        providers.Add(runtime);
        providers.Add(CounterProvider(options.CounterIntervalSeconds));
        if (options.NetworkEvents) providers.AddRange(Network.Select(n => new ProviderSpec(n, EventLevel.Informational, -1)));
        // Rundown (method names for stacks) is needed by every profile: allocation and exception stacks use it too.
        return new CaptureProfile(id, providers, Rundown: true);
    }
}

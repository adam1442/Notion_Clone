using System.Diagnostics;
using System.Globalization;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace PaintApp.Core.Perf;

/// <summary>
/// What a timing was measured on. Times are only comparable between equal <see cref="Fingerprint"/>s (OUR rule):
/// bytes allocated depend on the code and the runtime, not on the CPU, so they can be compared across machines of the same runtime.
/// </summary>
public sealed record MachineInfo(string Os, string Runtime, string Architecture, int Cores, bool Optimized, bool DebuggerAttached)
{
    public string Fingerprint => $"{Os}|{Runtime}|{Architecture}|{Cores}|{(Optimized ? "release" : "debug")}";

    public static MachineInfo Capture()
    {
        bool optimized = typeof(PerfRunner).Assembly.GetCustomAttribute<DebuggableAttribute>() is not { IsJITOptimizerDisabled: true };
        return new MachineInfo(
            RuntimeInformation.OSDescription, RuntimeInformation.FrameworkDescription,
            RuntimeInformation.ProcessArchitecture.ToString(), Environment.ProcessorCount, optimized, Debugger.IsAttached);
    }
}

public sealed record BaselineEntry(string Id, double MedianMs, long BytesPerRun, long Units);

/// <summary>A saved set of results: the thing a later run is compared with. A plain JSON file, versioned by <see cref="Schema"/>.</summary>
public sealed record PerfBaseline(int Schema, string CapturedAtUtc, MachineInfo Machine, ulong Seed, IReadOnlyList<BaselineEntry> Entries)
{
    public const int CurrentSchema = 1;

    private static readonly JsonSerializerOptions Json = new() { WriteIndented = true, PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    public static PerfBaseline From(IEnumerable<PerfResult> results, MachineInfo machine, ulong seed, DateTimeOffset now) =>
        new(CurrentSchema, now.UtcDateTime.ToString("O", CultureInfo.InvariantCulture), machine, seed,
            [.. results.Select(r => new BaselineEntry(r.Id, r.Time.Median, r.BytesPerRun, r.Units))]);

    public string ToJson() => JsonSerializer.Serialize(this, Json);

    /// <summary>Reads a baseline or throws <see cref="FormatException"/> with a sentence a person can act on. Never returns half a baseline.</summary>
    public static PerfBaseline FromJson(string json)
    {
        PerfBaseline? baseline;
        try { baseline = JsonSerializer.Deserialize<PerfBaseline>(json, Json); }
        catch (JsonException ex) { throw new FormatException("This is not a performance baseline file: " + ex.Message, ex); }

        if (baseline is null || baseline.Machine is null || baseline.Entries is null)
            throw new FormatException("This is not a performance baseline file (a required part is missing).");
        if (baseline.Schema != CurrentSchema)
            throw new FormatException($"The baseline has schema {baseline.Schema}; this build reads schema {CurrentSchema}.");
        if (baseline.Entries.Select(e => e.Id).Distinct().Count() != baseline.Entries.Count)
            throw new FormatException("The baseline lists the same scenario twice.");
        return baseline;
    }
}

using System.Text.Json;

namespace ProfilerHost.Tests;

/// <summary>
/// Appends one measured number to `$KK_PERF_OUT` (JSON lines). `scripts/profiler-budgets.mjs` compares the file with
/// docs/profiler/budgets.json and prints the CI table. Without the variable nothing is written.
/// </summary>
internal static class Perf
{
    public static void Record(string metric, double value)
    {
        if (Environment.GetEnvironmentVariable("KK_PERF_OUT") is { Length: > 0 } path)
            File.AppendAllText(path, JsonSerializer.Serialize(new { metric, value = Math.Round(value, 1) }) + "\n");
    }
}

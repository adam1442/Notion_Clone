using System.Globalization;
using System.Text;

namespace PaintApp.Core.Perf;

/// <summary>Lesson 42: plain-text tables. Invariant culture on purpose: a report pasted into a bug report must read the same on every machine.</summary>
public static class PerfReport
{
    private static string N(double value, string format = "0.###") => value.ToString(format, CultureInfo.InvariantCulture);

    public static string ToText(IReadOnlyList<PerfResult> results, MachineInfo machine, IEnumerable<string>? warnings = null)
    {
        var sb = new StringBuilder();
        sb.AppendLine("PaintApp performance lab");
        sb.AppendLine($"machine: {machine.Fingerprint}");
        foreach (string w in warnings ?? []) sb.AppendLine("WARNING: " + w);
        sb.AppendLine();
        int width = Math.Max(8, results.Count == 0 ? 8 : results.Max(r => r.Id.Length));
        sb.AppendLine($"{"scenario".PadRight(width)}  {"median ms",10}  {"p95 ms",10}  {"min ms",10}  {"µs/unit",10}  {"KiB/run",10}  {"gen0/1/2",9}  unit");
        foreach (PerfResult r in results)
        {
            string gc = $"{r.Gen0}/{r.Gen1}/{r.Gen2}";
            sb.AppendLine($"{r.Id.PadRight(width)}  {N(r.Time.Median, "0.000"),10}  {N(r.Time.P95, "0.000"),10}  {N(r.Time.Min, "0.000"),10}  {N(r.MicrosecondsPerUnit, "0.00"),10}  {N(r.BytesPerRun / 1024.0, "0.0"),10}  {gc,9}  {r.UnitName}");
        }

        return sb.ToString();
    }

    public static string ToText(IReadOnlyList<PerfDelta> deltas)
    {
        var sb = new StringBuilder();
        sb.AppendLine("comparison with the baseline");
        int width = Math.Max(8, deltas.Count == 0 ? 8 : deltas.Max(d => d.Id.Length));
        foreach (PerfDelta d in deltas)
        {
            string line = d.Presence switch
            {
                Presence.MissingNow => "MISSING (the baseline has it, this run does not)",
                Presence.NewNow => "new (not in the baseline)",
                _ => $"time {d.Time}{(d.Time == TimeVerdict.NotComparable ? " (other machine)" : $" x{N(d.TimeRatio, "0.00")}")}, allocation {d.Alloc} x{N(d.AllocRatio, "0.00")}",
            };
            sb.AppendLine($"{(d.IsRegression ? "REGRESSION" : "ok        ")}  {d.Id.PadRight(width)}  {line}");
        }

        return sb.ToString();
    }

    public static string ToMarkdown(IReadOnlyList<PerfResult> results, MachineInfo machine)
    {
        var sb = new StringBuilder();
        sb.AppendLine($"Machine: `{machine.Fingerprint}`");
        sb.AppendLine();
        sb.AppendLine("| scenario | median ms | p95 ms | µs/unit | KiB/run |");
        sb.AppendLine("|---|---:|---:|---:|---:|");
        foreach (PerfResult r in results)
            sb.AppendLine($"| {r.Id} | {N(r.Time.Median, "0.000")} | {N(r.Time.P95, "0.000")} | {N(r.MicrosecondsPerUnit, "0.00")} | {N(r.BytesPerRun / 1024.0, "0.0")} |");
        return sb.ToString();
    }
}

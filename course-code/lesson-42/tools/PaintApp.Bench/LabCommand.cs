using System.Globalization;
using PaintApp.Core.Perf;

namespace PaintApp.Bench;

/// <summary>
/// Lesson 42: the console face of the lab (the CI face). Exit code 0 = fine, 1 = a regression or a budget violation, 2 = bad arguments.
///   lab [--phases] [--iterations N] [--warmup N] [--seed S] [--filter text] [--save file.json] [--compare file.json] [--budgets] [--markdown]
/// </summary>
public static class LabCommand
{
    public static int Run(string[] args)
    {
        var options = new Dictionary<string, string?>(StringComparer.Ordinal);
        for (int i = 0; i < args.Length; i++)
        {
            if (!args[i].StartsWith("--", StringComparison.Ordinal)) return Fail($"Unexpected argument '{args[i]}'.");
            string key = args[i][2..];
            bool flag = key is "budgets" or "markdown" or "phases";
            if (flag) options[key] = null;
            else if (i + 1 < args.Length) options[key] = args[++i];
            else return Fail($"--{key} needs a value.");
        }

        string[] known = ["iterations", "warmup", "seed", "filter", "save", "compare", "budgets", "markdown", "phases"];
        foreach (string key in options.Keys)
            if (!known.Contains(key)) return Fail($"Unknown option --{key}.");

        if (!TryInt(options, "iterations", 9, out int iterations) || iterations < 1) return Fail("--iterations must be a positive integer.");
        if (!TryInt(options, "warmup", 2, out int warmup) || warmup < 0) return Fail("--warmup must be zero or more.");
        ulong seed = 1;
        if (options.TryGetValue("seed", out string? seedText) && !ulong.TryParse(seedText, NumberStyles.None, CultureInfo.InvariantCulture, out seed)) return Fail("--seed must be a non-negative integer.");

        string? filter = options.GetValueOrDefault("filter");
        PerfScenario[] scenarios = [.. PerfCatalog.All.Where(s => filter is null || s.Id.Contains(filter, StringComparison.OrdinalIgnoreCase))];
        if (scenarios.Length == 0) return Fail($"No scenario matches '{filter}'.");

        if (options.ContainsKey("phases"))
        {
            foreach (PerfScenario scenario in scenarios)
            {
                using IPerfCase perfCase = scenario.Create(seed);
                if (perfCase is not IPhasedPerfCase phased) continue;
                Console.WriteLine($"{scenario.Id}  ({perfCase.Units} {perfCase.UnitName}s)");
                foreach (PhaseCost c in phased.Phases())
                    Console.WriteLine($"    {c.Phase,-7} {c.Ms.ToString("0.000", CultureInfo.InvariantCulture),9} ms {(c.Bytes / 1024.0).ToString("0.0", CultureInfo.InvariantCulture),10} KiB");
            }

            return 0;
        }

        var perf = new PerfOptions { Iterations = iterations, Warmup = warmup, Seed = seed };
        MachineInfo machine = MachineInfo.Capture();
        IReadOnlyList<string> warnings = PerfEnvironment.Warnings(machine, Environment.GetEnvironmentVariable("PAINTAPP_SURFACE"));
        IReadOnlyList<PerfResult> results = PerfRunner.MeasureAll(scenarios, perf, new Progress<string>(Console.Error.WriteLine));
        Console.WriteLine(options.ContainsKey("markdown") ? PerfReport.ToMarkdown(results, machine) : PerfReport.ToText(results, machine, warnings));

        int exit = 0;
        if (options.GetValueOrDefault("save") is { } savePath)
        {
            File.WriteAllText(savePath, PerfBaseline.From(results, machine, seed, DateTimeOffset.UtcNow).ToJson());
            Console.WriteLine($"baseline written to {savePath}");
        }

        if (options.GetValueOrDefault("compare") is { } comparePath)
        {
            try
            {
                PerfBaseline baseline = PerfBaseline.FromJson(File.ReadAllText(comparePath));
                IReadOnlyList<PerfDelta> deltas = PerfComparer.Compare(baseline, results, machine, reportMissing: filter is null);
                Console.WriteLine(PerfReport.ToText(deltas));
                if (deltas.Any(d => d.IsRegression)) exit = 1;
            }
            catch (Exception ex) when (ex is FormatException or IOException)
            {
                return Fail(ex.Message);
            }
        }

        if (options.ContainsKey("budgets"))
        {
            IReadOnlyList<BudgetViolation> violations = PerfBudgets.Check(results, PerfBudgets.Default);
            foreach (BudgetViolation v in violations) Console.WriteLine($"BUDGET {v.Id}: {v.Actual} bytes > {v.Max}");
            if (violations.Count > 0) exit = 1;
            else Console.WriteLine("allocation budgets: all inside");
        }

        return exit;
    }

    private static bool TryInt(Dictionary<string, string?> options, string key, int fallback, out int value)
    {
        value = fallback;
        return !options.TryGetValue(key, out string? text) || int.TryParse(text, NumberStyles.None, CultureInfo.InvariantCulture, out value);
    }

    private static int Fail(string message)
    {
        Console.Error.WriteLine(message);
        return 2;
    }
}

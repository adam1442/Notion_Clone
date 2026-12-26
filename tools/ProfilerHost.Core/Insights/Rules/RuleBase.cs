using System.Globalization;
using ProfilerHost.Core.Analysis.Cpu;

namespace ProfilerHost.Core.Insights.Rules;

/// <summary>A small, deterministic check over <see cref="InsightInput"/>. `Check` says whether the data needed exists at all.</summary>
public interface IInsightRule
{
    string Id { get; }
    string Category { get; }
    /// <summary>null = the rule can run; otherwise the reason it cannot (shown as "More checks available").</summary>
    NotEvaluated? Check(InsightInput input);
    IReadOnlyList<Finding> Evaluate(InsightInput input);
}

public abstract class Rule : IInsightRule
{
    public abstract string Id { get; }
    public abstract string Category { get; }
    protected virtual Need[] Needs => [];
    /// <summary>Glossary id of the "Learn more" link.</summary>
    protected virtual string Learn => "";

    public virtual NotEvaluated? Check(InsightInput input)
    {
        foreach (var need in Needs)
            if (!input.Has(need, out var reason, out var preset)) return new NotEvaluated(Id, Category, reason, preset);
        return null;
    }

    public abstract IReadOnlyList<Finding> Evaluate(InsightInput input);

    protected static IReadOnlyList<Finding> None => [];

    protected static Dictionary<string, string> V(params (string Key, object Value)[] values) =>
        values.ToDictionary(v => v.Key, v => Convert.ToString(v.Value, CultureInfo.InvariantCulture) ?? "");

    protected Finding Make(string severity, string confidence, int impact, Dictionary<string, string> values,
        IEnumerable<Evidence>? evidence = null, IEnumerable<CodeLocation?>? locations = null, TimeRange? range = null,
        RelatedView? view = null, string? key = null)
    {
        string Text(string part) => InsightTexts.Render($"{Id}.{part}", values);
        var before = InsightTexts.TryGet($"{Id}.before") is null ? null : Text("before");
        var after = InsightTexts.TryGet($"{Id}.after") is null ? null : Text("after");
        return new Finding
        {
            Id = key is null ? Id : $"{Id}:{key}",
            RuleId = Id,
            Category = Category,
            Severity = severity,
            Confidence = confidence,
            Title = Text("title"),
            WhatHappened = Text("what"),
            WhyItMatters = Text("why"),
            HowToFix = Text("fix"),
            CodeBefore = before,
            CodeAfter = after,
            Evidence = (evidence ?? []).ToList(),
            Locations = (locations ?? []).Where(l => l is not null).Select(l => l!).ToList(),
            TimeRange = range,
            LearnMoreKey = Learn,
            ImpactScore = Math.Clamp(impact, 0, 100),
            RelatedView = view,
        };
    }

    /// <summary>Linear map of <paramref name="v"/> from [lo, hi] to [outLo, outHi], clamped.</summary>
    protected static int Scale(double v, double lo, double hi, int outLo, int outHi)
    {
        if (hi <= lo) return outHi;
        var f = Math.Clamp((v - lo) / (hi - lo), 0, 1);
        return (int)Math.Round(outLo + f * (outHi - outLo));
    }

    protected static CodeLocation? Loc(MethodDto? m) => m is null ? null : new CodeLocation(m.Name, m.TypeName, m.File, m.Line, m.MethodId);
    protected static string Name(MethodDto? m) => m is null ? "unknown code" : string.IsNullOrEmpty(m.TypeName) ? m.Name : m.TypeName + "." + m.Name;

    /// <summary>The longest stretch of buckets that satisfy <paramref name="test"/>: when it starts and ends (ms) and how many seconds it lasts.</summary>
    protected static (double FromMs, double ToMs, double Seconds, double Peak)? LongestRun(Bucketed b, Func<double, bool> test)
    {
        (double, double, double, double)? best = null;
        var start = -1;
        var peak = 0.0;
        for (var k = 0; k <= b.V.Length; k++)
        {
            var on = k < b.V.Length && !double.IsNaN(b.V[k]) && test(b.V[k]);
            if (on)
            {
                if (start < 0) { start = k; peak = 0; }
                peak = Math.Max(peak, b.V[k]);
            }
            else if (start >= 0)
            {
                var seconds = (k - start) * b.StepMs / 1000;
                if (best is null || seconds > best.Value.Item3) best = (start * b.StepMs, k * b.StepMs, seconds, peak);
                start = -1;
            }
        }
        return best;
    }

    protected static Evidence E(string metric, string value, string? unit = null, string? threshold = null, TimeRange? range = null, bool advanced = false) =>
        new(metric, value, unit, threshold, range, advanced);

    /// <summary>Heap size after each full (gen 2) collection, oldest first.</summary>
    protected static List<(double TimeMs, long Bytes)> Gen2Trend(InsightInput i) =>
        i.Gcs.Where(g => g.Generation == 2 && g.HeapAfterBytes is > 0).OrderBy(g => g.StartMs).Select(g => (g.StartMs, g.HeapAfterBytes!.Value)).ToList();
}

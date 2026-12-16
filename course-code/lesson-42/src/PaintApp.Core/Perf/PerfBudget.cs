namespace PaintApp.Core.Perf;

/// <param name="Why">One sentence: what the limit protects. A budget nobody can explain gets raised the first time it fails.</param>
public sealed record AllocationBudget(string Id, long MaxBytesPerRun, string Why);

public sealed record BudgetViolation(string Id, long Actual, long Max);

/// <summary>
/// Lesson 42: limits that are the same on every machine. Bytes allocated by one run are a property of the CODE (and the runtime version),
/// so a unit test can assert them; a time limit in a unit test would fail on a busy laptop and teach people to ignore red tests.
/// Every number below was measured by the author on Linux, Release, with <c>PerfRunner</c> (see the lesson) and then given head-room
/// of 1.5 times. They are OUR numbers, not a standard, and a Windows run may need larger ones (untested).
/// </summary>
public static class PerfBudgets
{
    public static IReadOnlyList<AllocationBudget> Default { get; } =
    [
        new("brush.baseline", 38_000_000, "measured 25.6 MB: almost all of it is the commit in End (the stroke's whole bounding box), not the dabs"),
        new("brush.shape-dynamics", 38_000_000, "jitter is arithmetic on structs: the stroke costs what the plain stroke costs (measured 25.2 MB)"),
        new("brush.scatter", 54_000_000, "measured 36.3 MB: scatter widens the stroke's bounding box, and bytes follow that box"),
        new("brush.transfer", 38_000_000, "opacity/flow jitter is arithmetic (measured 25.6 MB)"),
        new("brush.color", 38_000_000, "colour jitter is arithmetic (measured 25.6 MB)"),
        new("brush.texture", 38_000_000, "the pattern is read, never copied (measured 25.6 MB)"),
        new("brush.dual", 38_000_000, "the dual mask is computed per pixel, not stored (measured 25.6 MB; it is TIME that dual costs, not memory)"),
        new("brush.noise", 38_000_000, "noise is computed per pixel (measured 25.6 MB)"),
        new("brush.wet-edges", 48_000_000, "the filter needs a float plane of the box: measured 32.3 MB"),
        new("brush.all", 62_000_000, "every group together (measured 41.0 MB)"),
        new("brush.diameter-500", 200_000_000, "a 500 px brush: the box is huge; measured 134.6 MB for 12 points (it goes through the large-object heap)"),
        new("surface.tiled-write-read", 1_200_000, "one 1 MiB result array; a second copy would show here (measured 1.02 MiB)"),
        new("file.paintdoc-sparse", 3_000_000, "only two small tiles are stored (measured 1.5 MiB)"),
        new("file.paintdoc-dense", 50_000_000, "the dense file holds every pixel (measured 32.0 MiB)"),
    ];

    /// <summary>Results without a budget and budgets without a result are ignored (a partial run is normal).</summary>
    public static IReadOnlyList<BudgetViolation> Check(IEnumerable<PerfResult> results, IEnumerable<AllocationBudget> budgets)
    {
        Dictionary<string, AllocationBudget> byId = budgets.ToDictionary(b => b.Id);
        var violations = new List<BudgetViolation>();
        foreach (PerfResult r in results)
        {
            if (byId.TryGetValue(r.Id, out AllocationBudget? budget) && r.BytesPerRun > budget.MaxBytesPerRun)
                violations.Add(new BudgetViolation(r.Id, r.BytesPerRun, budget.MaxBytesPerRun));
        }

        return violations;
    }
}

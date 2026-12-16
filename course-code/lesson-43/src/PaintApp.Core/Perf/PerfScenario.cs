namespace PaintApp.Core.Perf;

/// <summary>
/// One prepared measurement. Everything expensive that is NOT the thing we want to time (building the canvas, the path, the brush)
/// happens in the constructor of the implementation; <see cref="Run"/> is the only code the runner times.
/// Rules of a good case: <see cref="Run"/> leaves the world as it found it (so run N+1 does the same work as run 1),
/// and it uses ONE thread (the allocation counter of the runner only sees the calling thread).
/// </summary>
public interface IPerfCase : IDisposable
{
    /// <summary>How many "units" one Run processes (dabs, pixels, ...). Lets a report say "µs per dab" instead of only "ms per run".</summary>
    long Units { get; }

    string UnitName { get; }

    void Run();

    /// <summary>A hash of the RESULT of one Run (not timed). Same seed ⇒ same value; this is how the lab proves the work is repeatable.</summary>
    long Checksum();
}

/// <summary>Time and bytes of one named part of a run (<see cref="IPhasedPerfCase.Phases"/>).</summary>
public sealed record PhaseCost(string Phase, double Ms, long Bytes);

/// <summary>A case that can say WHERE its time and bytes go (an optional extra; the runner does not need it).</summary>
public interface IPhasedPerfCase : IPerfCase
{
    IReadOnlyList<PhaseCost> Phases();
}

/// <summary>
/// A named, seeded recipe for an <see cref="IPerfCase"/>. To measure something new you add ONE of these to <see cref="PerfCatalog"/>;
/// the runner, the report, the baseline file, the window and the benchmark tool need no change.
/// </summary>
/// <param name="Id">Stable key ("brush.scatter"). It is the key in baseline files: renaming it breaks old baselines.</param>
/// <param name="Group">Rows of the same group are listed together ("brush", "surface", "file").</param>
/// <param name="Lessons">Which lesson explains the code under test.</param>
/// <param name="Create">Builds a fresh case for a seed. All randomness (path, pixels) must come from the seed.</param>
public sealed record PerfScenario(string Id, string Group, string Title, string Lessons, Func<ulong, IPerfCase> Create);

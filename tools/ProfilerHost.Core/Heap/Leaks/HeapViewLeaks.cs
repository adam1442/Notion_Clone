using ProfilerHost.Core.Heap.Wpf;

namespace ProfilerHost.Core.Heap;

/// <summary>Facts the rules read from one snapshot.</summary>
public sealed partial class HeapView
{
    public static IReadOnlyList<IHeapRule> Rules { get; } =
    [
        new EventHandlerLeakRule(), new TimerLeakRule(), new StaticReferenceRule(), new WindowsNotReleasedRule(), new ValueChangedLeakRule(),
        new CollectionViewRule(), new LargeCollectionRule(), new LargeImagesRule(), new DuplicateStringsRule(), new FinalizerBacklogRule(),
        new DisposablesRule(),
    ];

    private const int MaxFindings = 50;

    internal bool IsGarbageObject(int i) => IsGarbage(i);
    internal string NameOfType(int type) => TypeName(type);
    internal string ModuleOfType(int type) => S(_types[type].ModuleId);
    internal uint SizeOf(int i) => _sizes[i];
    internal KRootKind RootKindOf(int rootObject) => (KRootKind)Roots[Search.RootEntry[rootObject]].Kind;
    internal IEnumerable<int> FinalizerQueued() => Roots.Where(r => r.Kind == (byte)KRootKind.Finalizer).Select(r => (int)r.Object).Distinct();

    /// <summary>The type id with the most instances among those with this name.</summary>
    public int? TypeIdOf(string name, string module)
    {
        var counts = new int[_types.Length];
        foreach (var t in _typeIds) counts[t]++;
        return Enumerable.Range(0, _types.Length).Where(t => TypeName(t) == name && ModuleOfType(t) == module)
            .OrderByDescending(t => counts[t]).Select(t => (int?)t).FirstOrDefault();
    }

    /// <summary>Retained bytes per (type, module); null when the heap is over the dominator budget.</summary>
    internal Dictionary<(string, string), long>? RetainedByName()
    {
        if (RetainedPerType() is not { } retained) return null;
        var result = new Dictionary<(string, string), long>();
        for (var t = 0; t < _types.Length; t++)
        {
            var key = (TypeName(t), ModuleOfType(t));
            result[key] = result.GetValueOrDefault(key) + (long)retained[t];
        }
        return result;
    }

    public HeapFindingsResult Findings(HeapView? baseline, HeapParams p)
    {
        // Builds the retained sizes first when they fit, so evidence can carry them.
        var notes = new List<string> { "Every finding is Suspected: check the evidence before changing code." };
        var tree = Dominators();
        if (tree is null) notes.Add(Unavailable!);
        if (Partial) notes.Add("This snapshot is partial: some references are missing, so findings may be incomplete or wrong.");
        var context = new RuleContext(this, baseline, p.UserModules);
        var findings = new List<HeapFinding>();
        for (var r = 0; r < Rules.Count; r++)
        {
            Cancel.ThrowIfCancellationRequested();
            Progress?.Invoke("rules", 100 * r / Rules.Count);
            findings.AddRange(Rules[r].Find(context));
        }
        var ordered = findings
            .OrderBy(f => f.Severity switch { "high" => 0, "warning" => 1, _ => 2 })
            .ThenBy(f => f.Confidence switch { "high" => 0, "medium" => 1, _ => 2 })
            .ThenByDescending(f => f.Evidence.Sum(e => e.RetainedBytes ?? e.Bytes))
            .ThenBy(f => f.Title, StringComparer.Ordinal)
            .Take(MaxFindings).ToList();
        return new(ordered, Partial, notes);
    }
}

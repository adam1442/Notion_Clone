using ProfilerHost.Core.Heap.Paths;

namespace ProfilerHost.Core.Heap.Wpf;

/// <summary>How an instance is held, judged from its shortest root path.</summary>
public enum Hold { Temporary, PropertyDescriptor, Timer, CollectionView, EventHandler, StaticReference, Other }

/// <summary>The snapshot facts the rules work on. A rule may use nothing else.</summary>
public sealed class RuleContext
{
    private const int MaxSample = 200;
    private readonly Dictionary<int, IReadOnlyList<(Hold Hold, List<int> Path, int Count)>> _holds = [];

    public HeapView View { get; }
    public HeapView? Baseline { get; }
    public string[]? UserModules { get; }
    /// <summary>Live instances per type id.</summary>
    public Dictionary<int, List<int>> Instances { get; } = [];

    public RuleContext(HeapView view, HeapView? baseline, string[]? userModules)
    {
        View = view;
        Baseline = baseline;
        UserModules = userModules;
        for (var i = 0; i < view.Objects; i++)
        {
            if (view.IsGarbageObject(i)) continue;
            var t = view.TypeOf(i);
            if (!Instances.TryGetValue(t, out var list)) Instances[t] = list = [];
            list.Add(i);
        }
    }

    public string Name(int type) => View.NameOfType(type);
    public IReadOnlyList<string> Bases(int type) => View.Bases(type);
    public bool IsUser(int type) => HeapView.IsUser(View.ModuleOfType(type), UserModules) && !Name(type).StartsWith("System.", StringComparison.Ordinal);
    public long Bytes(IEnumerable<int> objects) => objects.Sum(o => (long)View.SizeOf(o));

    /// <summary>Sum of retained sizes; instances of one type that contain each other are not told apart here.</summary>
    public long? Retained(int type) => View.RetainedPerType() is { } r ? (long)r[type] : null;

    public IReadOnlyList<string> Path(List<int> path) => View.Group(path, 1, 32).FriendlySteps;

    public FindingEvidence Evidence(int type, long count, List<int>? path, string? detail = null) =>
        new(Name(type), count, Bytes(Instances[type]), Retained(type), path is null ? [] : Path(path),
            count == Instances[type].Count ? detail : $"{(detail is null ? "" : detail + ". ")}Sizes are for all {Instances[type].Count} objects of this type");

    /// <summary>For a Window type: how many instances were closed (`Window._disposed`); null when not recorded.</summary>
    public (int Closed, int Known) Closed(int type)
    {
        int closed = 0, known = 0;
        foreach (var o in Instances[type])
        {
            if (View.FieldBits(o, "_disposed") is not { } bits) continue;
            known++;
            if (bits != 0) closed++;
        }
        return (closed, known);
    }

    /// <summary>A sample of the type's instances grouped by how they are held, with one example path each.</summary>
    public IReadOnlyList<(Hold Hold, List<int> Path, int Count)> Holds(int type)
    {
        if (_holds.TryGetValue(type, out var known)) return known;
        var all = Instances[type];
        var sample = Math.Min(all.Count, MaxSample);
        var found = new Dictionary<Hold, (List<int> Path, int Count)>();
        for (var s = 0; s < sample; s++)
        {
            if ((s & 31) == 0) View.Cancel.ThrowIfCancellationRequested();
            var path = View.Search.PathTo(all[(int)((long)s * all.Count / sample)]);
            if (path.Count == 0) continue;
            var hold = Classify(path);
            found[hold] = found.TryGetValue(hold, out var f) ? (f.Path, f.Count + 1) : (path, 1);
        }
        // Scale the sample up to the type's instance count.
        return _holds[type] = found.Select(f => (f.Key, f.Value.Path, sample == all.Count ? f.Value.Count : (int)((long)f.Value.Count * all.Count / sample))).ToList();
    }

    [Flags]
    private enum Kind { None = 0, Delegate = 1, View = 2, Descriptor = 4, Timer = 8, CollectionView = 16, Container = 32 }

    private readonly Dictionary<int, Kind> _kinds = [];

    /// <summary>Name checks once per type, not once per hop.</summary>
    private Kind KindOf(int type)
    {
        if (_kinds.TryGetValue(type, out var kind)) return kind;
        var name = Name(type);
        var bases = Bases(type);
        if (TypeKinds.IsDelegate(name, bases)) kind |= Kind.Delegate;
        if (TypeKinds.IsView(name, bases)) kind |= Kind.View;
        if (name.EndsWith("PropertyChangeTracker", StringComparison.Ordinal) || bases.Contains("System.ComponentModel.PropertyDescriptor")) kind |= Kind.Descriptor;
        if (TypeKinds.IsTimer(name, bases)) kind |= Kind.Timer;
        if (bases.Contains("System.Windows.Data.CollectionView") || name.EndsWith("CollectionView", StringComparison.Ordinal)) kind |= Kind.CollectionView;
        if (name.EndsWith(']') || TypeKinds.Collection(name, bases) is not null) kind |= Kind.Container;
        return _kinds[type] = kind;
    }

    public Hold Classify(List<int> path)
    {
        var root = View.RootKindOf(path[0]);
        if (root is KRootKind.Stack or KRootKind.Finalizer) return Hold.Temporary;
        var seen = Kind.None; // what appears before the current hop
        var delegateBelowLongLived = false;
        for (var k = 0; k < path.Count - 1; k++)
        {
            var kind = KindOf(View.TypeOf(path[k]));
            // Not below a view: whatever hangs below a view dies with it.
            if ((kind & Kind.Delegate) != 0 && (seen & Kind.View) == 0)
            {
                // The delegate's target is the object itself, or the closure that captured it.
                var rest = path.Count - 2 - k;
                if (rest <= 1 && View.Via(path[k], path[k + 1]).Field == "_target")
                    delegateBelowLongLived |= rest == 0 || Name(View.TypeOf(path[k + 1])).Contains("+<>c", StringComparison.Ordinal);
            }
            seen |= kind;
        }
        bool descriptor = (seen & Kind.Descriptor) != 0, timer = (seen & Kind.Timer) != 0, collectionView = (seen & Kind.CollectionView) != 0;
        if (descriptor) return Hold.PropertyDescriptor;
        if (timer) return Hold.Timer;
        if (collectionView) return Hold.CollectionView;
        if (delegateBelowLongLived) return Hold.EventHandler;
        if (root == KRootKind.Static && path.Count <= 6 && path.Take(path.Count - 1).All(o => (KindOf(View.TypeOf(o)) & Kind.Container) != 0)) return Hold.StaticReference;
        return Hold.Other;
    }
}

/// <summary>One heuristic. Findings are always "Suspected": the evidence is there for the user to check.</summary>
public interface IHeapRule
{
    IEnumerable<HeapFinding> Find(RuleContext context);
}

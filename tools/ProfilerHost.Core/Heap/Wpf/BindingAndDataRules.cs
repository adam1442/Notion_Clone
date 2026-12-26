namespace ProfilerHost.Core.Heap.Wpf;

/// <summary>`PropertyDescriptor.AddValueChanged` without `RemoveValueChanged`.</summary>
public sealed class ValueChangedLeakRule : IHeapRule
{
    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        foreach (var (type, _) in c.Instances)
        {
            if (!TypeKinds.IsUi(c.Name(type), c.Bases(type)) && !c.IsUser(type)) continue;
            foreach (var (hold, path, count) in c.Holds(type))
                if (hold == Hold.PropertyDescriptor)
                    yield return RuleText.ValueChanged(TypeKinds.Short(c.Name(type)), c.Name(type), count, c.Evidence(type, count, path));
        }
    }
}

/// <summary>A collection view kept by a static (CollectionViewSource.GetDefaultView of a long-lived list).</summary>
public sealed class CollectionViewRule : IHeapRule
{
    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        foreach (var (type, instances) in c.Instances)
        {
            if (!c.IsUser(type) || instances.Count < 10) continue;
            foreach (var (hold, path, count) in c.Holds(type))
                if (hold == Hold.CollectionView && count >= 10 && c.View.RootKindOf(path[0]) == KRootKind.Static)
                    yield return RuleText.CollectionView(TypeKinds.Short(c.Name(type)), c.Name(type), count, c.Evidence(type, count, path));
        }
    }
}

/// <summary>A large list that only lives because a static field or a singleton holds it.</summary>
public sealed class LargeCollectionRule : IHeapRule
{
    public const long ManyItems = 1000;

    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        var reported = new HashSet<string>();
        foreach (var (type, instances) in c.Instances)
        {
            var name = c.Name(type);
            if (TypeKinds.Collection(name, c.Bases(type)) is null) continue;
            foreach (var o in instances)
            {
                var (items, itemType) = c.View.CollectionInfo(o);
                if (items is not >= ManyItems) continue;
                var path = c.View.Search.PathTo(o);
                // static → collection, or static → singleton → collection. An inner List of an ObservableCollection
                // is one hop deeper and is reported by its owner.
                if (path.Count is 0 or > 2 || c.View.RootKindOf(path[0]) != KRootKind.Static) continue;
                var retained = c.View.CachedDominators is { } tree ? (long?)tree.Retained[o] : null;
                var key = name + "/" + path[0];
                if (!reported.Add(key)) continue;
                var what = itemType is null ? "items" : TypeKinds.Short(itemType) + " objects";
                yield return RuleText.LargeCollection(TypeKinds.Short(name), name, items.Value, what,
                    new FindingEvidence(name, 1, c.View.SizeOf(o), retained, c.Path(path), $"{items} items"));
            }
        }
    }
}

/// <summary>Many bitmaps. Their pixels are native memory, which a managed snapshot cannot measure.</summary>
public sealed class LargeImagesRule : IHeapRule
{
    public const int ManyImages = 20;

    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        foreach (var (type, instances) in c.Instances)
        {
            var name = c.Name(type);
            var bitmap = name is "System.Windows.Media.Imaging.BitmapImage" or "System.Drawing.Bitmap"
                || c.Bases(type).Contains("System.Windows.Media.Imaging.BitmapSource") && name.StartsWith("System.Windows.Media.Imaging.", StringComparison.Ordinal);
            if (!bitmap || instances.Count < ManyImages) continue;
            yield return RuleText.Images(TypeKinds.Short(name), name, instances.Count, c.Evidence(type, instances.Count, c.View.Search.PathTo(instances[0])));
        }
    }
}

public sealed class DuplicateStringsRule : IHeapRule
{
    public const long MinWastedBytes = 100 * 1024;

    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        var rows = c.View.Summary(new SnapshotInfo(), new HeapParams { UserModules = c.UserModules }).Strings.Duplicates;
        var wasted = rows.Sum(r => r.WastedBytes);
        if (wasted < MinWastedBytes) yield break;
        yield return RuleText.DuplicateStrings(HeapView.Bytes(wasted), rows.Take(5)
            .Select(r => new FindingEvidence("System.String", r.Count, r.WastedBytes, null, [], $"\"{r.Text}\"")).ToList());
    }
}

public sealed class FinalizerBacklogRule : IHeapRule
{
    public const int ManyWaiting = 100;

    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        var waiting = c.View.FinalizerQueued().GroupBy(c.View.TypeOf).OrderByDescending(g => g.Count()).ToList();
        var total = waiting.Sum(g => g.Count());
        if (total < ManyWaiting) yield break;
        yield return RuleText.Finalizers(total, waiting.Take(5)
            .Select(g => new FindingEvidence(c.Name(g.Key), g.Count(), c.Bytes(g), null, [], "waiting for the finalizer")).ToList());
    }
}

/// <summary>Many live objects that hold connections, handles or native memory.</summary>
public sealed class DisposablesRule : IHeapRule
{
    private static readonly (string Type, int Min)[] Watched =
    [
        ("System.Net.Http.HttpClient", 5), ("System.Data.SqlClient.SqlConnection", 20), ("Microsoft.Data.SqlClient.SqlConnection", 20),
        ("Microsoft.Data.Sqlite.SqliteConnection", 20), ("System.IO.FileStream", 100), ("System.Drawing.Bitmap", 50),
    ];

    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        foreach (var (type, instances) in c.Instances)
        {
            var name = c.Name(type);
            var min = Watched.FirstOrDefault(w => w.Type == name).Min;
            if (min == 0 || instances.Count < min) continue;
            yield return RuleText.Disposables(TypeKinds.Short(name), name, instances.Count, c.Evidence(type, instances.Count, c.View.Search.PathTo(instances[0])));
        }
    }
}

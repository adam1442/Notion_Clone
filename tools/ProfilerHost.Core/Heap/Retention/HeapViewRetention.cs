using System.Globalization;
using ProfilerHost.Core.Heap.Retention;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Heap;

/// <summary>Retained sizes and the dominator tree views.</summary>
public sealed partial class HeapView
{
    private readonly string _path;
    private DominatorTree? _dominators;
    private ulong[]? _retainedByType;

    /// <summary>Above this estimate the tree is not built and the views say so (no out-of-memory crash).</summary>
    public long DominatorBudgetBytes { get; set; } = 400L * 1024 * 1024;
    public Action<string, int>? Progress { get; set; }

    private string? Unavailable => DominatorTree.EstimateBytes(Objects, _reader.EdgeCount) > DominatorBudgetBytes
        ? $"Retained sizes are not computed for a heap this large ({Objects} objects, {_reader.EdgeCount} references); sizes shown are the objects' own sizes."
        : null;

    /// <summary>Already computed or cached on disk; never builds.</summary>
    internal DominatorTree? CachedDominators => _dominators ??= DominatorCache.TryLoad(_path, Objects);

    /// <summary>Loads or builds (and caches) the tree. Null when the heap is over the memory budget.</summary>
    public DominatorTree? Dominators()
    {
        if (CachedDominators is { } cached) return cached;
        var edges = Edges;
        if (Unavailable is not null) return null;
        Progress?.Invoke("dominators", 0);
        var tree = DominatorTree.Compute(FirstEdge, edges, _sizes, Roots.Select(r => (int)r.Object), x => Progress?.Invoke("dominators", x), Cancel);
        DominatorCache.Save(_path, tree);
        Progress?.Invoke("dominators", 100);
        return _dominators = tree;
    }

    internal ulong[]? RetainedPerType() =>
        _retainedByType ??= Dominators()?.RetainedByGroup(_typeIds, _types.Length, Cancel);

    private static long ReachableBytes(DominatorTree tree, uint[] sizes)
    {
        long total = 0;
        for (var i = 0; i < sizes.Length; i++)
            if (tree.Idom[i] != DominatorTree.Unreachable) total += sizes[i];
        return total;
    }

    private static double Percent(long part, long whole) => whole <= 0 ? 0 : Math.Round(100.0 * part / whole, 2);

    public static string Bytes(long bytes) => bytes switch
    {
        >= 1024L * 1024 * 1024 => (bytes / 1073741824.0).ToString("0.#", CultureInfo.InvariantCulture) + " GB",
        >= 1024 * 1024 => (bytes / 1048576.0).ToString("0.#", CultureInfo.InvariantCulture) + " MB",
        >= 1024 => (bytes / 1024.0).ToString("0.#", CultureInfo.InvariantCulture) + " KB",
        _ => bytes + " bytes",
    };

    private static string Freed(long count, long bytes) => count == 1
        ? $"If this object were released, about {Bytes(bytes)} would be freed"
        : $"If these {count} objects were released, about {Bytes(bytes)} would be freed";

    public HeapDominatorResult DominatorRows(HeapParams p)
    {
        if (Dominators() is not { } tree) return new(0, [], 0, true, Unavailable);
        var parent = p.Parent ?? (string.IsNullOrEmpty(p.Address) ? DominatorTree.SuperRoot : Find(p.Address));
        if (p.Parent is null && !string.IsNullOrEmpty(p.Address) && Find(p.Address) < 0) throw new ProtocolException("E_BAD_REQUEST", "Unknown `address`.");
        if (parent < DominatorTree.SuperRoot || parent >= Objects) throw new ProtocolException("E_BAD_REQUEST", "Unknown `parent` object.");
        var total = ReachableBytes(tree, _sizes);
        var children = new List<int>();
        var hasChildren = new HashSet<int>();
        for (var i = 0; i < Objects; i++)
        {
            if (tree.Idom[i] == parent) children.Add(i);
            if (tree.Idom[i] >= 0) hasChildren.Add(tree.Idom[i]);
        }

        HeapDominatorRow Object(int i) => new("object", i, Hex(Addresses[i]), TypeOf(i), TypeName(TypeOf(i)), 1, _sizes[i], (long)tree.Retained[i],
            Percent((long)tree.Retained[i], total), hasChildren.Contains(i), Freed(1, (long)tree.Retained[i]));

        List<HeapDominatorRow> rows;
        if (p.TypeId is { } type)
            rows = children.Where(i => TypeOf(i) == type).Select(Object).ToList();
        else
        {
            // Several children of one type become a group; siblings never overlap, so their sizes add up.
            rows = children.GroupBy(TypeOf).Select(g =>
            {
                if (g.Count() == 1) return Object(g.First());
                var retained = g.Sum(i => (long)tree.Retained[i]);
                return new HeapDominatorRow("type", null, null, g.Key, TypeName(g.Key), g.Count(), g.Sum(i => (long)_sizes[i]), retained,
                    Percent(retained, total), true, Freed(g.Count(), retained));
            }).ToList();
        }
        var page = rows.OrderByDescending(r => r.RetainedBytes).ThenBy(r => r.TypeId).ThenBy(r => r.ObjectIndex)
            .Skip(Math.Max(0, p.Offset)).Take(Page(p.Limit)).ToList();
        return new(rows.Count, page, total, Partial, Partial ? "The snapshot is partial: some references are missing." : null);
    }

    public HeapRetainedTypesResult RetainedByType(HeapParams p)
    {
        var tree = Dominators();
        var retained = RetainedPerType();
        var rows = Rows(p with { Sort = "bytes", IncludeGarbage = false }, out _, out var bytes);
        var total = tree is null ? bytes : ReachableBytes(tree, _sizes);
        var result = rows.Select(r => new HeapRetainedTypeRow(r.TypeId, r.Type, r.Module, r.Count, r.Bytes,
                retained is null ? null : (long)retained[r.TypeId], retained is null ? null : Percent((long)retained[r.TypeId], total), r.IsUserType))
            .OrderByDescending(r => r.RetainedBytes ?? r.Bytes).ThenBy(r => r.Type, StringComparer.Ordinal).ToList();
        return new(result.Count, result.Skip(Math.Max(0, p.Offset)).Take(Page(p.Limit)).ToList(), total, Partial || tree is null,
            tree is null ? Unavailable : Partial ? "The snapshot is partial: some references are missing." : null);
    }

    public HeapDominatorResult TopRetained(HeapParams p)
    {
        if (Dominators() is not { } tree) return new(0, [], 0, true, Unavailable);
        var total = ReachableBytes(tree, _sizes);
        var limit = Page(p.Limit);
        var keep = Math.Max(0, p.Offset) + limit;
        var top = new PriorityQueue<int, ulong>();
        var count = 0;
        for (var i = 0; i < Objects; i++)
        {
            if (tree.Idom[i] == DominatorTree.Unreachable) continue;
            if (p.MyCodeOnly && !IsUser(S(_types[TypeOf(i)].ModuleId), p.UserModules)) continue;
            count++;
            top.Enqueue(i, tree.Retained[i]);
            if (top.Count > keep) top.Dequeue();
        }
        var parents = tree.Idom.Where(d => d >= 0).ToHashSet();
        var best = new List<int>();
        while (top.TryDequeue(out var i, out _)) best.Add(i);
        best.Reverse();
        var rows = best.Skip(Math.Max(0, p.Offset)).Select(i => new HeapDominatorRow("object", i, Hex(Addresses[i]), TypeOf(i), TypeName(TypeOf(i)), 1,
            _sizes[i], (long)tree.Retained[i], Percent((long)tree.Retained[i], total), parents.Contains(i), Freed(1, (long)tree.Retained[i]))).ToList();
        return new(count, rows, total, Partial, Partial ? "The snapshot is partial: some references are missing." : null);
    }
}

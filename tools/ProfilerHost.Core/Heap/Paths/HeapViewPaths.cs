using ProfilerHost.Core.Heap.Paths;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Heap;

/// <summary>Retention paths ("why is this object still alive?").</summary>
public sealed partial class HeapView
{
    private const int MaxSample = 500;
    private const int DefaultDepth = 64;

    private uint[]? _edges;
    private RootSearch? _search;
    private string[][]? _bases;

    /// <summary>Set for each query by the service (queries on one view never run at the same time).</summary>
    public CancellationToken Cancel { get; set; }

    public int Objects => _typeIds.Length;
    private uint[] FirstEdge => _firstEdge ??= _reader.Column<uint>(KSection.FirstEdge);

    private uint[] Edges
    {
        get
        {
            if (_edges is not null) return _edges;
            if ((_reader.Flags & KFileFlags.TypesOnly) != 0)
                throw new ProtocolException("E_BAD_REQUEST", "This is a type-only snapshot: it has no references. Take a full snapshot.");
            return _edges = _reader.Column<uint>(KSection.Edges);
        }
    }

    internal RootSearch Search
    {
        get
        {
            var edges = Edges;
            return _search ??= RootSearch.Run(Objects, FirstEdge, edges, Roots, Cancel);
        }
    }

    internal IReadOnlyList<string> Bases(int type)
    {
        if (_bases is null)
        {
            var ids = _reader.Column<uint>(KSection.BaseTypes);
            _bases = Enumerable.Range(0, _types.Length)
                .Select(t => ids.Length > t && ids[t] != 0 ? S(ids[t]).Split('\n') : []).ToArray();
        }
        return _bases[type];
    }

    internal int TypeOf(int i) => (int)_typeIds[i];

    private int FieldSlot(int type, string name)
    {
        for (var f = 0; f < _types[type].FieldCount; f++)
            if (S(_fields[_types[type].FirstField + f].NameId) == name) return f;
        return -1;
    }

    /// <summary>The recorded value of a named field: bits of a primitive, or the target's object index for a reference.</summary>
    internal ulong? FieldBits(int i, string name)
    {
        var slot = FieldSlot(TypeOf(i), name);
        return slot >= 0 && Record(i) is { } v && slot < v.SlotCount ? v.Slot(slot) : null;
    }

    internal int? FieldObject(int i, string name) => FieldBits(i, name) is { } index && index < (ulong)Objects ? (int)index : null;

    /// <summary>How `from` refers to `to`. Unknown for struct-embedded and dependent-handle references.</summary>
    internal (string? Field, int? Index) Via(int from, int to)
    {
        if (Record(from) is not { } v) return (null, null);
        var type = TypeOf(from);
        var array = Is(type, KTypeFlags.Array);
        for (var s = 0; s < v.SlotCount; s++)
        {
            if (Field(type, array ? 0 : s) is not { } f || (KFieldKind)f.Kind != KFieldKind.Reference || v.Slot(s) != (ulong)to) continue;
            return array ? (null, s) : (S(f.NameId), null);
        }
        return (null, null);
    }

    /// <summary>Number of items of a known collection object and the element type named in its generic arguments.</summary>
    internal (long? Items, string? ItemType) CollectionInfo(int i)
    {
        var type = TypeOf(i);
        var name = TypeName(type);
        if (TypeKinds.Collection(name, Bases(type)) is not { } what) return (null, null);
        string? itemType = null;
        var open = name.IndexOf('<');
        if (open > 0 && name.EndsWith('>') && what is "list" or "set") itemType = name[(open + 1)..^1];
        long? items = null;
        if (FieldBits(i, "_size") is { } size) items = (long)size;
        else if (FieldBits(i, "_count") is { } count) items = (long)count - (long)(FieldBits(i, "_freeCount") ?? 0);
        else if (FieldObject(i, "items") is { } inner && FieldBits(inner, "_size") is { } wrapped) items = (long)wrapped;
        return (items is >= 0 and < int.MaxValue ? items : null, itemType);
    }

    /// <summary>Objects of a path as hops, with runs of the same link collapsed and very long paths shortened.</summary>
    internal PathGroup Group(IReadOnlyList<int> path, int count, int maxDepth)
    {
        var entry = Roots[Search.RootEntry[path[0]]];
        var kind = (KRootKind)entry.Kind;
        var root = S(entry.DescriptionId);
        var hops = new List<(int Object, string? Field, int? Index, int Repeat)>();
        for (var k = 0; k < path.Count; k++)
        {
            if ((k & 0xFFFF) == 0xFFFF) Cancel.ThrowIfCancellationRequested();
            var o = path[k];
            // Only links that repeat need the (costly) field lookup once; the rest of a run is counted.
            if (k > 1 && hops.Count > 1 && TypeOf(o) == TypeOf(path[k - 1]) && TypeOf(path[k - 1]) == TypeOf(path[k - 2])
                && Via(path[k - 1], o).Field == hops[^1].Field)
            {
                hops[^1] = hops[^1] with { Repeat = hops[^1].Repeat + 1 };
                continue;
            }
            var via = k == 0 ? (null, null) : Via(path[k - 1], o);
            hops.Add((o, via.Field, via.Index, 1));
        }
        var truncated = path.Count <= Search.DepthOf(path[^1]);
        if (hops.Count > maxDepth)
        {
            var head = maxDepth / 2;
            hops.RemoveRange(head, hops.Count - maxDepth);
            truncated = true;
        }

        var retained = CachedDominators?.Retained;
        var rows = hops.Select(h => new PathHop(h.Object, Hex(Addresses[h.Object]), TypeOf(h.Object), TypeName(TypeOf(h.Object)), h.Field, h.Index,
            _sizes[h.Object], retained is null ? null : (long)retained[h.Object], h.Repeat)).ToList();
        var facts = hops.Select(h =>
        {
            var (items, itemType) = CollectionInfo(h.Object);
            return new HopFacts(TypeName(TypeOf(h.Object)), Bases(TypeOf(h.Object)), h.Field, items, itemType, h.Repeat);
        }).ToList();
        var signature = $"{kind} {root}" + string.Concat(rows.Select(r => $" → {(r.Field is { } f ? "." + f + " " : "")}{r.Type}"));
        var friendly = FriendlySteps.Build(kind, root, facts);
        if (truncated) friendly.Insert(Math.Min(friendly.Count, 2), "… (part of this very long chain is not shown)");
        return new(signature, count, Camel(kind), root, kind == KRootKind.Stack, truncated, rows, friendly);
    }

    private static int Depth(int requested) => requested <= 0 ? DefaultDepth : Math.Clamp(requested, 4, 256);
    private static int PathCount(int requested) => requested <= 0 ? 3 : Math.Min(requested, 20);

    public HeapPathsResult Paths(HeapParams p)
    {
        var notes = new List<string> { "These are the shortest paths. Other references may also keep the objects alive." };
        if (Partial) notes.Add("This snapshot is partial: some references are missing.");
        if (p.ObjectIndex is not null || !string.IsNullOrEmpty(p.Address)) return ObjectPaths(p, notes);
        if (p.TypeId is not { } type || type < 0 || type >= _types.Length)
            throw new ProtocolException("E_BAD_REQUEST", "`heap.paths` needs `objectIndex`, `address` or a known `typeId`.");
        var (groups, instances, sampled, unreached) = TypePaths(type, PathCount(p.MaxPaths), Depth(p.MaxDepth), p.IncludeGarbage);
        if (unreached > 0) notes.Add($"{unreached} sampled objects have no path from a recorded root (garbage, or held by a reference the snapshot could not see).");
        return new(type, TypeName(type), instances, sampled, unreached, groups, Partial, notes);
    }

    /// <summary>Paths of an evenly spaced sample of a type's instances, grouped by signature, most common first.</summary>
    internal (List<PathGroup> Groups, int Instances, int Sampled, int Unreached) TypePaths(int type, int maxPaths, int maxDepth, bool includeGarbage)
    {
        var all = new List<int>();
        for (var i = 0; i < _typeIds.Length; i++)
            if (_typeIds[i] == type && (includeGarbage || !IsGarbage(i))) all.Add(i);
        var sample = Math.Min(all.Count, MaxSample);
        var search = Search;
        // First pass: group by the chain of types (cheap). Field names are looked up for one path per group only.
        var groups = new Dictionary<string, (List<int> Path, int Count)>();
        var unreached = 0;
        for (var s = 0; s < sample; s++)
        {
            if ((s & 31) == 0) Cancel.ThrowIfCancellationRequested();
            var path = search.PathTo(all[(int)((long)s * all.Count / sample)]);
            if (path.Count == 0) { unreached++; continue; }
            var key = new System.Text.StringBuilder().Append(Roots[search.RootEntry[path[0]]].DescriptionId);
            var previous = -1;
            foreach (var o in path)
            {
                if (TypeOf(o) != previous) key.Append(',').Append(previous = TypeOf(o));
            }
            var k = key.ToString();
            groups[k] = groups.TryGetValue(k, out var g) ? (g.Path, g.Count + 1) : (path, 1);
        }
        var top = groups.Values.OrderByDescending(g => g.Count).ThenBy(g => g.Path.Count).ThenBy(g => g.Path[^1]).Take(maxPaths)
            .Select(g => Group(g.Path, g.Count, maxDepth)).ToList();
        return (top, all.Count, sample, unreached);
    }

    private HeapPathsResult ObjectPaths(HeapParams p, List<string> notes)
    {
        var target = p.ObjectIndex ?? Find(p.Address!);
        if (target < 0 || target >= Objects) throw new ProtocolException("E_BAD_REQUEST", "Unknown object.");
        var search = Search;
        var type = TypeOf(target);
        var shortest = search.PathTo(target);
        if (shortest.Count == 0)
        {
            notes.Add("No recorded root reaches this object. It is probably garbage.");
            return new(type, TypeName(type), 1, 1, 1, [], Partial, notes);
        }
        var max = PathCount(p.MaxPaths);
        var groups = new List<PathGroup> { Group(shortest, 1, Depth(p.MaxDepth)) };
        if (max > 1 && shortest.Count > 1)
        {
            // Other direct holders of the object, each with its own shortest path.
            var others = new List<List<int>>();
            var firstEdge = FirstEdge;
            var edges = Edges;
            for (var from = 0; from < Objects && others.Count < 200; from++)
            {
                if (from == shortest[^2] || from == target) continue;
                for (var e = firstEdge[from]; e < firstEdge[from + 1]; e++)
                {
                    if (edges[e] != target) continue;
                    var path = search.PathTo(from);
                    // Skip loops back through the target and the runtime's object[] behind a static field.
                    if (path.Count == 0 || path.Contains(target) || path.Skip(1).Any(o => search.RootEntry.ContainsKey(o))) break;
                    path.Add(target);
                    others.Add(path);
                    break;
                }
            }
            foreach (var path in others.OrderBy(x => x.Count))
            {
                if (groups.Count >= max) break;
                var group = Group(path, 1, Depth(p.MaxDepth));
                if (groups.All(g => g.Signature != group.Signature)) groups.Add(group);
            }
        }
        return new(type, TypeName(type), 1, 1, 0, groups, Partial, notes);
    }

    private int Find(string text)
    {
        if (!ulong.TryParse(text.StartsWith("0x", StringComparison.OrdinalIgnoreCase) ? text[2..] : text, System.Globalization.NumberStyles.HexNumber,
                System.Globalization.CultureInfo.InvariantCulture, out var address))
            throw new ProtocolException("E_BAD_REQUEST", "`address` must be a hexadecimal number.");
        return Array.BinarySearch(Addresses, address);
    }
}

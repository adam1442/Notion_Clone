namespace ProfilerHost.Core.Heap.Paths;

/// <summary>
/// Breadth-first search from all roots at once: the parent chain of every object is a shortest path from a root.
/// Works on the CSR columns only (three int arrays with the queue, 12 bytes per object). No recursion.
///
/// Chains can be millions of objects long. A path longer than <see cref="Head"/> + <see cref="Tail"/> is returned as
/// its first and last part, so that looking at hundreds of instances stays cheap.
///
/// Lasting roots (statics, handles) are searched first. Stack and finalizer roots are temporary, so they only explain
/// objects that nothing lasting holds.
/// </summary>
public sealed class RootSearch
{
    public const int IsRoot = -1;
    public const int Unreached = -2;
    public const int Head = 8192;
    public const int Tail = 256;

    private readonly int[] _depth;
    /// <summary>For objects deeper than <see cref="Head"/>: their ancestor at depth Head - 1.</summary>
    private readonly int[] _anchor;

    /// <summary>Per object: the previous object on the path, <see cref="IsRoot"/> or <see cref="Unreached"/>.</summary>
    public readonly int[] Parent;
    /// <summary>For objects that are roots: the index of the preferred entry in the root table.</summary>
    public readonly Dictionary<int, int> RootEntry = [];

    private RootSearch(int n)
    {
        Parent = new int[n];
        Array.Fill(Parent, Unreached);
        _depth = new int[n];
        _anchor = new int[n];
    }

    /// <summary>0 is the most useful explanation; tiers above 0 are searched only for what is still unreached.</summary>
    public static (int Tier, int Rank) Priority(KRootKind kind) => kind switch
    {
        KRootKind.Static => (0, 0),
        KRootKind.ThreadStatic => (0, 1),
        KRootKind.PinnedHandle => (0, 3),
        KRootKind.StrongHandle => (0, 4),
        KRootKind.Other => (0, 5),
        KRootKind.Stack => (1, 2),
        _ => (2, 6),
    };

    public static RootSearch Run(int n, ReadOnlySpan<uint> firstEdge, ReadOnlySpan<uint> edges, IReadOnlyList<KRoot> roots, CancellationToken ct = default)
    {
        var search = new RootSearch(n);
        var parent = search.Parent;
        var queue = new int[n];
        var tail = 0;
        var head = 0;
        var ordered = Enumerable.Range(0, roots.Count)
            .OrderBy(i => Priority((KRootKind)roots[i].Kind))
            .ThenBy(i => i)
            .ToList();
        var next = 0;
        for (var tier = 0; tier < 3; tier++)
        {
            for (; next < ordered.Count && Priority((KRootKind)roots[ordered[next]].Kind).Tier == tier; next++)
            {
                var o = (int)roots[ordered[next]].Object;
                if (o < 0 || o >= n || parent[o] != Unreached) continue;
                parent[o] = IsRoot;
                search.RootEntry[o] = ordered[next];
                queue[tail++] = o;
            }
            while (head < tail)
            {
                if ((head & 0xFFFF) == 0) ct.ThrowIfCancellationRequested();
                var from = queue[head++];
                for (var e = firstEdge[from]; e < firstEdge[from + 1]; e++)
                {
                    var to = (int)edges[(int)e];
                    if (parent[to] != Unreached) continue;
                    parent[to] = from;
                    var depth = search._depth[to] = search._depth[from] + 1;
                    if (depth >= Head) search._anchor[to] = depth == Head ? from : search._anchor[from];
                    queue[tail++] = to;
                }
            }
        }
        return search;
    }

    /// <summary>Number of hops from the root to the object.</summary>
    public int DepthOf(int target) => _depth[target];

    /// <summary>
    /// Root first, `target` last. Empty when no root reaches the target. For very deep objects the middle is left out
    /// (then `Count` is less than `DepthOf(target) + 1`).
    /// </summary>
    public List<int> PathTo(int target)
    {
        var path = new List<int>();
        if (Parent[target] == Unreached) return path;
        var o = target;
        if (_depth[target] >= Head + Tail)
        {
            for (var k = 0; k < Tail; k++, o = Parent[o]) path.Add(o);
            o = _anchor[target];
        }
        for (; o != IsRoot; o = Parent[o]) path.Add(o);
        path.Reverse();
        return path;
    }
}

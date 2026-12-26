namespace ProfilerHost.Core.Heap.Retention;

/// <summary>
/// Dominator tree and retained sizes of an object graph. A virtual super-root points at every root object.
/// Object D dominates X when every path from any root to X goes through D; the retained size of D is what would be
/// freed if D were released.
///
/// Lengauer–Tarjan with path compression, fully iterative (a linked list of millions of nodes must not overflow the
/// stack), O(E log N). Pure arrays: knows nothing about types or snapshot files.
/// </summary>
public sealed class DominatorTree
{
    /// <summary>Immediate dominator is the super-root (only the roots as a whole keep the object alive).</summary>
    public const int SuperRoot = -1;
    public const int Unreachable = -2;

    public readonly int[] Idom;
    public readonly ulong[] Retained;
    public int ReachableCount { get; }

    public DominatorTree(int[] idom, ulong[] retained)
    {
        Idom = idom;
        Retained = retained;
        ReachableCount = idom.Count(d => d != Unreachable);
    }

    /// <summary>Rough peak working set of <see cref="Compute"/> including its inputs (an estimate).</summary>
    public static long EstimateBytes(long objects, long edges) => objects * 70 + edges * 8;

    public static DominatorTree Compute(
        ReadOnlySpan<uint> firstEdge, ReadOnlySpan<uint> edges, ReadOnlySpan<uint> sizes, IEnumerable<int> rootObjects,
        Action<int>? progress = null, CancellationToken ct = default)
    {
        var n = sizes.Length;
        var roots = rootObjects.Where(r => r >= 0 && r < n).Distinct().ToArray();

        // Depth-first numbering; number 0 is the super-root, unvisited objects keep 0 in `number`.
        var number = new int[n];
        var vertex = new int[n + 1];
        var parent = new int[n + 1];
        var count = 0;
        var stack = new int[n];
        var cursor = new uint[n];
        vertex[0] = -1;
        foreach (var root in roots)
        {
            if (number[root] != 0) continue;
            number[root] = ++count;
            vertex[count] = root;
            parent[count] = 0;
            var top = 0;
            stack[0] = root;
            cursor[0] = firstEdge[root];
            while (top >= 0)
            {
                var from = stack[top];
                if (cursor[top] >= firstEdge[from + 1]) { top--; continue; }
                var to = (int)edges[(int)cursor[top]++];
                if (number[to] != 0) continue;
                number[to] = ++count;
                vertex[count] = to;
                parent[count] = number[from];
                stack[++top] = to;
                cursor[top] = firstEdge[to];
                if ((count & 0xFFFF) == 0) ct.ThrowIfCancellationRequested();
            }
        }
        stack = [];
        cursor = [];
        progress?.Invoke(25);

        // Predecessors, in number space.
        var first = new int[count + 2];
        foreach (var root in roots) first[number[root] + 1]++;
        for (var w = 1; w <= count; w++)
        {
            var from = vertex[w];
            for (var e = firstEdge[from]; e < firstEdge[from + 1]; e++) first[number[(int)edges[(int)e]] + 1]++;
        }
        for (var i = 1; i < first.Length; i++) first[i] += first[i - 1];
        var preds = new int[first[^1]];
        var fill = first.AsSpan(0, count + 1).ToArray();
        foreach (var root in roots) preds[fill[number[root]]++] = 0;
        for (var w = 1; w <= count; w++)
        {
            var from = vertex[w];
            for (var e = firstEdge[from]; e < firstEdge[from + 1]; e++) preds[fill[number[(int)edges[(int)e]]]++] = w;
        }
        fill = [];
        ct.ThrowIfCancellationRequested();
        progress?.Invoke(40);

        var semi = new int[count + 1];
        var label = new int[count + 1];
        var ancestor = new int[count + 1];
        var idom = new int[count + 1];
        var bucket = new int[count + 1];
        var bucketNext = new int[count + 1];
        var chain = new int[count + 1];
        for (var i = 0; i <= count; i++) { semi[i] = label[i] = i; ancestor[i] = bucket[i] = -1; }

        int Eval(int v)
        {
            if (ancestor[v] < 0) return v;
            var length = 0;
            for (var u = v; ancestor[ancestor[u]] >= 0; u = ancestor[u]) chain[length++] = u;
            while (length > 0)
            {
                var x = chain[--length];
                var a = ancestor[x];
                if (semi[label[a]] < semi[label[x]]) label[x] = label[a];
                ancestor[x] = ancestor[a];
            }
            return label[v];
        }

        for (var w = count; w >= 1; w--)
        {
            if ((w & 0xFFFF) == 0)
            {
                ct.ThrowIfCancellationRequested();
                progress?.Invoke(40 + (int)(50L * (count - w) / count));
            }
            for (var p = first[w]; p < first[w + 1]; p++)
            {
                var u = Eval(preds[p]);
                if (semi[u] < semi[w]) semi[w] = semi[u];
            }
            bucketNext[w] = bucket[semi[w]];
            bucket[semi[w]] = w;
            var up = parent[w];
            ancestor[w] = up;
            for (var v = bucket[up]; v >= 0;)
            {
                var following = bucketNext[v];
                var u = Eval(v);
                idom[v] = semi[u] < semi[v] ? u : up;
                v = following;
            }
            bucket[up] = -1;
        }
        for (var w = 1; w <= count; w++)
            if (idom[w] != semi[w]) idom[w] = idom[idom[w]];
        progress?.Invoke(90);

        var result = new int[n];
        Array.Fill(result, Unreachable);
        var retained = new ulong[n];
        for (var w = 1; w <= count; w++)
        {
            var o = vertex[w];
            result[o] = idom[w] == 0 ? SuperRoot : vertex[idom[w]];
            retained[o] = sizes[o];
        }
        // A dominator always has a smaller number, so one backwards pass accumulates whole subtrees.
        for (var w = count; w >= 1; w--)
            if (idom[w] != 0) retained[vertex[idom[w]]] += retained[vertex[w]];
        return new DominatorTree(result, retained);
    }

    /// <summary>
    /// For each group (type) the sum of retained sizes of its topmost instances only: an instance already dominated
    /// by another instance of the same group is inside that one's retained size and is not added again.
    /// </summary>
    public ulong[] RetainedByGroup(ReadOnlySpan<uint> groupOf, int groups, CancellationToken ct = default)
    {
        var n = Idom.Length;
        // Children lists of the dominator tree; slot n is the super-root.
        var head = new int[n + 1];
        var next = new int[n];
        Array.Fill(head, -1);
        for (var i = n - 1; i >= 0; i--)
        {
            if (Idom[i] == Unreachable) continue;
            var d = Idom[i] == SuperRoot ? n : Idom[i];
            next[i] = head[d];
            head[d] = i;
        }
        var sum = new ulong[groups];
        var active = new int[groups];
        var stack = new int[n + 1];
        var top = 0;
        stack[0] = n;
        var steps = 0;
        while (top >= 0)
        {
            if ((++steps & 0xFFFF) == 0) ct.ThrowIfCancellationRequested();
            var node = stack[top];
            var child = head[node];
            if (child >= 0)
            {
                head[node] = next[child]; // consumed: `head` doubles as the cursor
                var g = (int)groupOf[child];
                if (active[g]++ == 0) sum[g] += Retained[child];
                stack[++top] = child;
            }
            else
            {
                if (node != n) active[(int)groupOf[node]]--;
                top--;
            }
        }
        return sum;
    }
}

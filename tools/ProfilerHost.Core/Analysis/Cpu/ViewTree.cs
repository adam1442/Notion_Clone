namespace ProfilerHost.Core.Analysis.Cpu;

/// <summary>Sample totals of one node, method or thread. Time is in microseconds.</summary>
public struct Stat
{
    public long Us, Count, Wait, Native;

    public void Add(in Stat o)
    {
        Us += o.Us;
        Count += o.Count;
        Wait += o.Wait;
        Native += o.Native;
    }

    public void Add(in SampleRecord s)
    {
        Us += s.WeightUs;
        Count++;
        if (s.Kind == SampleKind.Waiting) Wait++;
        else if (s.Kind == SampleKind.Native) Native++;
    }
}

/// <summary>
/// The top-down call tree of one filter: either the cache's trie, or that trie with runs of non-user frames folded
/// into one "[External code]" node.
/// </summary>
public sealed class ViewTree
{
    public required int[] Parent { get; init; }
    public required int[] Method { get; init; }
    public required Stat[] Self { get; init; }
    public required Stat[] Inclusive { get; init; }
    /// <summary>The method is already further up the stack: not counted again in per-method totals.</summary>
    public required bool[] Repeat { get; init; }
    private int[] _childStart = [], _children = [];
    public Stat Total;

    public ReadOnlySpan<int> Children(int node) =>
        _children.AsSpan(_childStart[node + 1], _childStart[node + 2] - _childStart[node + 1]);

    public ReadOnlySpan<int> Roots => Children(-1);

    public static ViewTree Build(CpuData data, Stat[] baseSelf, Func<int, bool>? isUser)
    {
        var parents = new List<int>();
        var methods = new List<int>();
        var self = new List<Stat>();
        var map = new int[data.NodeParent.Length];
        var intern = new Dictionary<(int, int), int>();
        for (var i = 0; i < map.Length; i++)
        {
            var p = data.NodeParent[i] < 0 ? -1 : map[data.NodeParent[i]];
            var m = data.NodeMethod[i];
            if (isUser is not null && m != CpuData.TruncatedMethod && !isUser(m)) m = CpuData.ExternalMethod;
            int node;
            if (m == CpuData.ExternalMethod && p >= 0 && methods[p] == m) node = p;
            else if (!intern.TryGetValue((p, m), out node))
            {
                intern[(p, m)] = node = parents.Count;
                parents.Add(p);
                methods.Add(m);
                self.Add(default);
            }
            map[i] = node;
            var sum = self[node];
            sum.Add(baseSelf[i]);
            self[node] = sum;
        }

        var n = parents.Count;
        var inclusive = self.ToArray();
        for (var i = n - 1; i >= 0; i--)
            if (parents[i] >= 0) inclusive[parents[i]].Add(inclusive[i]);
        var tree = new ViewTree { Parent = [.. parents], Method = [.. methods], Self = [.. self], Inclusive = inclusive, Repeat = new bool[n] };
        foreach (var s in tree.Self) tree.Total.Add(s);

        // Children with samples, heaviest first (compressed rows; slot 0 holds the roots).
        var start = new int[n + 2];
        for (var i = 0; i < n; i++)
            if (inclusive[i].Count > 0) start[parents[i] + 2]++;
        for (var i = 1; i < start.Length; i++) start[i] += start[i - 1];
        var children = new int[start[n + 1]];
        var next = (int[])start.Clone();
        for (var i = 0; i < n; i++)
            if (inclusive[i].Count > 0) children[next[parents[i] + 1]++] = i;
        for (var i = 0; i <= n; i++)
            children.AsSpan(start[i], start[i + 1] - start[i]).Sort((a, b) =>
                inclusive[b].Us != inclusive[a].Us ? inclusive[b].Us.CompareTo(inclusive[a].Us) : a.CompareTo(b));
        (tree._childStart, tree._children) = (start, children);

        // Depth first, counting how often each method is on the current path.
        var onPath = new int[data.Methods.Length];
        var stack = new Stack<(int Node, bool Leave)>();
        for (var i = 0; i < n; i++)
            if (parents[i] < 0) stack.Push((i, false));
        var all = new List<int>[n];
        for (var i = 0; i < n; i++)
            if (parents[i] >= 0) (all[parents[i]] ??= []).Add(i);
        while (stack.TryPop(out var item))
        {
            var m = tree.Method[item.Node];
            if (item.Leave)
            {
                onPath[m]--;
                continue;
            }
            tree.Repeat[item.Node] = onPath[m]++ > 0;
            stack.Push((item.Node, true));
            foreach (var c in all[item.Node] ?? []) stack.Push((c, false));
        }
        return tree;
    }
}

/// <summary>
/// A tree grown on demand from a <see cref="ViewTree"/>: "who calls this" (walking up), "what does this call" (walking
/// down) and the bottom-up view. Recursion is safe because the first level only takes the outermost occurrences.
/// </summary>
public sealed class LazyTree
{
    public sealed class Node
    {
        public int Id;
        public int? ParentId;
        public int Method;
        public Stat Self, Inclusive;
        public List<(int Origin, int Cursor)> Entries = [];
        public List<Node>? Children;
    }

    private enum Shape { Callers, Callees, BottomUp }

    private readonly ViewTree _tree;
    private readonly Shape _shape;
    private readonly List<Node> _nodes = [];

    public List<Node> Roots { get; }

    /// <param name="method">The method looked at; null = bottom-up view of all methods.</param>
    public LazyTree(ViewTree tree, int? method, bool callees)
    {
        _tree = tree;
        _shape = method is null ? Shape.BottomUp : callees ? Shape.Callees : Shape.Callers;
        var entries = Enumerable.Range(0, tree.Method.Length)
            .Where(i => method is { } m
                ? tree.Method[i] == m && !tree.Repeat[i] && tree.Inclusive[i].Count > 0
                : tree.Self[i].Count > 0)
            .Select(i => (i, i));
        Roots = Group(entries, null);
    }

    public Node? Find(int id) => id > 0 && id <= _nodes.Count ? _nodes[id - 1] : null;

    private IEnumerable<(int Origin, int Cursor)> Next(Node node)
    {
        foreach (var (origin, cursor) in node.Entries)
            if (_shape == Shape.Callees)
                foreach (var child in _tree.Children(cursor).ToArray()) yield return (child, child);
            else if (_tree.Parent[cursor] >= 0)
                yield return (origin, _tree.Parent[cursor]);
    }

    public int ChildCount(Node node) => node.Children?.Count ?? Next(node).Select(e => _tree.Method[e.Cursor]).Distinct().Count();

    public List<Node> Children(Node node) => node.Children ??= Group(Next(node), node);

    private List<Node> Group(IEnumerable<(int Origin, int Cursor)> entries, Node? parent)
    {
        var groups = new Dictionary<int, Node>();
        foreach (var (origin, cursor) in entries)
        {
            var m = _tree.Method[cursor];
            if (!groups.TryGetValue(m, out var node)) groups[m] = node = new Node { Method = m, ParentId = parent?.Id };
            node.Entries.Add((origin, cursor));
            if (_shape == Shape.BottomUp)
            {
                node.Inclusive.Add(_tree.Self[origin]);
                if (parent is null) node.Self.Add(_tree.Self[origin]);
            }
            else
            {
                node.Inclusive.Add(_tree.Inclusive[origin]);
                node.Self.Add(_tree.Self[origin]);
            }
        }
        var list = groups.Values.OrderByDescending(g => g.Inclusive.Us).ThenBy(g => g.Method).ToList();
        foreach (var node in list)
        {
            _nodes.Add(node);
            node.Id = _nodes.Count;
        }
        return list;
    }
}

using ProfilerHost.Core.Analysis.Symbols;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Analysis.Cpu;

/// <summary>Answers the CPU views of `query` for one loaded cache. Not thread safe: the service serialises calls.</summary>
public sealed class CpuViews(CpuData data, SymbolResolver symbols)
{
    private const string Wall = "wall";
    public const int MaxFlameRows = 5000;
    private const int DefaultFlameRows = 2000;
    private const int MaxFlameBytes = 850_000;
    private const int MaxSeriesPoints = 2000;

    private readonly record struct Filter(long FromUs, long ToUs, string Threads, bool Running, bool IncludeIdle);

    private sealed record Aggregate(Stat[] NodeSelf, long IdleHidden, long Running, long Waiting, long Native);

    private readonly List<(string Key, ViewTree Tree, Aggregate Sum)> _trees = [];
    private readonly List<(string Key, LazyTree Tree)> _lazy = [];

    public CpuData Data => data;

    private Filter FilterOf(QueryParams q)
    {
        if (q.Samples is not (null or "all" or "running")) throw Bad("`samples` is \"all\" or \"running\".");
        var from = q.Range is null ? 0 : (long)Math.Clamp(q.Range.FromMs * 1000, 0, uint.MaxValue);
        var to = q.Range is null ? long.MaxValue : (long)Math.Clamp(q.Range.ToMs * 1000, 0, uint.MaxValue);
        var threads = q.Threads is { Length: > 0 } ? string.Join(',', q.Threads.Order()) : "";
        return new(from, to, threads, q.Samples == "running", q.IncludeIdle);
    }

    private bool[] ThreadMask(QueryParams q) =>
        data.Meta.Threads.Select(t => q.Threads is not { Length: > 0 } || q.Threads.Contains(t.ThreadId)).ToArray();

    private void ForEach(QueryParams q, CpuData.SampleVisitor visit, Action? hiddenIdle, CancellationToken ct)
    {
        var f = FilterOf(q);
        var mask = ThreadMask(q);
        data.ForEachSample(f.FromUs, f.ToUs, (in SampleRecord s) =>
        {
            if (!mask[s.Thread]) return;
            if (!f.IncludeIdle && (s.Flags & SampleRecord.Idle) != 0) hiddenIdle?.Invoke();
            else if (!f.Running || s.Kind == SampleKind.Running) visit(in s);
        }, ct);
    }

    private bool IsUser(int method, QueryParams q)
    {
        if (method <= CpuData.TruncatedMethod) return false;
        var m = data.Methods[method];
        return q.UserModules is { Length: > 0 }
            ? q.UserModules.Any(u => string.Equals(u.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) ? u[..^4] : u, m.Module, StringComparison.OrdinalIgnoreCase))
            : !m.IsFramework;
    }

    private (string Key, ViewTree Tree, Aggregate Sum) Tree(QueryParams q, CancellationToken ct)
    {
        var key = FilterOf(q) + "|" + (q.CollapseExternal ? "c:" + string.Join(',', q.UserModules ?? []) : "");
        var found = _trees.FindIndex(t => t.Key == key);
        if (found >= 0) return _trees[found];

        var self = new Stat[data.NodeParent.Length];
        long idle = 0, running = 0, waiting = 0, native = 0;
        ForEach(q, (in SampleRecord s) =>
        {
            self[s.Node].Add(in s);
            if (s.Kind == SampleKind.Running) running++;
            else if (s.Kind == SampleKind.Waiting) waiting++;
            else native++;
        }, () => idle++, ct);
        var tree = ViewTree.Build(data, self, q.CollapseExternal ? m => IsUser(m, q) : null);
        var entry = (key, tree, new Aggregate(self, idle, running, waiting, native));
        if (_trees.Count >= 2) _trees.RemoveAt(0);
        _trees.Add(entry);
        return entry;
    }

    public QueryResult Query(QueryParams q, CancellationToken ct)
    {
        var limit = q.Limit <= 0 ? 100 : Math.Min(q.Limit, 500);
        var offset = Math.Max(0, q.Offset);
        var (key, tree, sum) = Tree(q, ct);
        IReadOnlyList<object> rows;
        IReadOnlyList<Series>? series = null;
        int total;
        switch (q.View)
        {
            case "cpu.hotspots": rows = HotSpots(q, tree, offset, limit, out total); break;
            case "cpu.calltree" when q.Mode is "hotPath": rows = HotPath(q, tree); total = rows.Count; offset = 0; break;
            case "cpu.calltree" when q.Mode is "bottomUp": rows = Lazy(q, key, tree, null, false, offset, limit, out total); break;
            case "cpu.calltree": rows = CallTree(q, tree, offset, limit, out total); break;
            case "cpu.callers" or "cpu.callees":
                var method = int.TryParse(q.Filter, out var id) && id >= 0 && id < data.Methods.Length ? id : throw Bad("`filter` must be a methodId.");
                rows = Lazy(q, key, tree, method, q.View == "cpu.callees" || q.Mode == "callees", offset, limit, out total);
                break;
            case "cpu.flame": rows = Flame(q, tree); total = rows.Count; offset = 0; break;
            case "cpu.threads": rows = Threads(q, ct); total = rows.Count; offset = 0; break;
            case "cpu.lines": rows = Lines(q, ct); total = rows.Count; offset = 0; break;
            case "timeline.series": series = Timeline(q, ct); rows = []; total = 0; break;
            default: throw new ProtocolException("E_NOT_IMPLEMENTED", $"View `{q.View}` is not implemented.");
        }
        var meta = data.Meta;
        var summary = new CpuSummary(q.Samples ?? "all", Ms(tree.Total.Us), tree.Total.Count, sum.Running, sum.Waiting, sum.Native,
            sum.IdleHidden, meta.TruncatedStacks, meta.MedianIntervalMs, meta.DurationMs, meta.Gaps, meta.Capped);
        return new(q.View, total, offset, rows, series, Wall, meta.LostEvents, meta.LostEvents > 0 || meta.Capped, summary);
    }

    private static ProtocolException Bad(string message) => new("E_BAD_REQUEST", message);

    private static double Ms(long us) => Math.Round(us / 1000.0, 3);

    private static double Percent(long part, long whole) => whole <= 0 ? 0 : Math.Round(100.0 * part / whole, 2);

    public MethodDto Method(int id, QueryParams q) => Method(id, IsUser(id, q), q.OutputDirs);

    public MethodDto Method(int id, bool isUser, string[]? outputDirs)
    {
        var m = data.Methods[id];
        var source = id <= CpuData.TruncatedMethod || m.IsFramework && !isUser
            ? new SourceLocation(null, null, null, false, null)
            : symbols.Resolve(m.ModulePath, m.Token, m.PdbGuid, outputDirs);
        return new(id, Cut(m.Name), Cut(m.TypeName), m.Namespace, m.Module, m.Token == 0 ? null : m.Token, isUser,
            source.File, source.Line, Cut(m.RawName), source.IsGenerated, source.Hint);
    }

    private static string Cut(string s) => s.Length <= 300 ? s : s[..299] + "…";

    private List<object> HotSpots(QueryParams q, ViewTree tree, int offset, int limit, out int total)
    {
        var self = new Stat[data.Methods.Length];
        var inclusive = new Stat[data.Methods.Length];
        for (var i = 0; i < tree.Method.Length; i++)
        {
            self[tree.Method[i]].Add(tree.Self[i]);
            if (!tree.Repeat[i]) inclusive[tree.Method[i]].Add(tree.Inclusive[i]);
        }

        bool Matches(int id)
        {
            if (inclusive[id].Count == 0) return false;
            var m = data.Methods[id];
            if (q.MyCodeOnly && !IsUser(id, q)) return false;
            if (q.Module is { Length: > 0 } && !string.Equals(q.Module, m.Module, StringComparison.OrdinalIgnoreCase)) return false;
            if (q.NamespacePrefix is { Length: > 0 } && !m.Namespace.StartsWith(q.NamespacePrefix, StringComparison.Ordinal)) return false;
            return q.Filter is not { Length: > 0 }
                || $"{m.Namespace}.{m.Name}|{m.Module}".Contains(q.Filter, StringComparison.OrdinalIgnoreCase);
        }

        var key = q.Sort?.Key ?? (q.Mode == "total" ? "inclusive" : "exclusive");
        var ids = Enumerable.Range(0, data.Methods.Length).Where(Matches).ToList();
        IOrderedEnumerable<int> ordered = key switch
        {
            "name" => ids.OrderBy(i => data.Methods[i].Name, StringComparer.OrdinalIgnoreCase),
            "inclusive" => ids.OrderByDescending(i => inclusive[i].Us).ThenByDescending(i => self[i].Us),
            _ => ids.OrderByDescending(i => self[i].Us).ThenByDescending(i => inclusive[i].Us),
        };
        var list = ordered.ThenBy(i => i).ToList();
        if (q.Sort is { } sort && sort.Desc == (key == "name")) list.Reverse();
        total = list.Count;
        return list.Skip(offset).Take(limit).Select(object (id) => new HotSpotRow(
            id, id, Method(id, q), inclusive[id].Count, self[id].Count, Ms(inclusive[id].Us), Ms(self[id].Us), Wall,
            inclusive[id].Wait, inclusive[id].Native, Percent(inclusive[id].Us, tree.Total.Us), Percent(self[id].Us, tree.Total.Us))).ToList();
    }

    /// <summary>
    /// Per-method self and total time of this recording for `cpu.diff`, keyed by <see cref="CpuDiff.KeyOf"/>. Methods are named without
    /// source lookup (cheap); the caller resolves the page it returns. Methods that share a key (overloads, generics) add up their
    /// self time; their total time takes the larger value so nothing exceeds the recording's total.
    /// </summary>
    public (Dictionary<string, MethodShare> Shares, long TotalUs, long TotalSamples) Shares(QueryParams q, CancellationToken ct)
    {
        var (_, tree, _) = Tree(q, ct);
        var self = new Stat[data.Methods.Length];
        var inclusive = new Stat[data.Methods.Length];
        for (var i = 0; i < tree.Method.Length; i++)
        {
            self[tree.Method[i]].Add(tree.Self[i]);
            if (!tree.Repeat[i]) inclusive[tree.Method[i]].Add(tree.Inclusive[i]);
        }

        var map = new Dictionary<string, MethodShare>(StringComparer.Ordinal);
        for (var id = 0; id < data.Methods.Length; id++)
        {
            if (inclusive[id].Count == 0 || id <= CpuData.TruncatedMethod) continue;
            var user = IsUser(id, q);
            if (q.MyCodeOnly && !user) continue;
            var key = CpuDiff.KeyOf(data.Methods[id]);
            if (map.TryGetValue(key, out var e))
                map[key] = e with { SelfUs = e.SelfUs + self[id].Us, InclusiveUs = Math.Max(e.InclusiveUs, inclusive[id].Us), SelfSamples = e.SelfSamples + self[id].Count };
            else
            {
                var m = data.Methods[id];
                var dto = new MethodDto(id, Cut(m.Name), Cut(m.TypeName), m.Namespace, m.Module, m.Token == 0 ? null : m.Token, user, null, null, Cut(m.RawName), false, null);
                map[key] = new MethodShare(id, dto, self[id].Us, inclusive[id].Us, self[id].Count);
            }
        }
        return (map, tree.Total.Us, tree.Total.Count);
    }

    /// <summary>The summary block of this view's current filter (what every CPU answer carries).</summary>
    public CpuSummary SummaryOf(QueryParams q, CancellationToken ct) => Query(q with { View = "cpu.hotspots", Limit = 1, Offset = 0 }, ct).Summary;

    private CallTreeRow Row(QueryParams q, ViewTree tree, int node) => new(
        node + 1, tree.Parent[node] < 0 ? null : tree.Parent[node] + 1, tree.Method[node], Method(tree.Method[node], q),
        tree.Inclusive[node].Count, tree.Self[node].Count, Ms(tree.Inclusive[node].Us), Ms(tree.Self[node].Us), Wall,
        tree.Inclusive[node].Wait, tree.Inclusive[node].Native,
        Percent(tree.Inclusive[node].Us, tree.Total.Us), Percent(tree.Self[node].Us, tree.Total.Us),
        tree.Children(node).Length, tree.Repeat[node]);

    private static int NodeOf(ViewTree tree, int? id) =>
        id is null ? -1 : id > 0 && id <= tree.Method.Length ? id.Value - 1 : throw Bad("Unknown `parentId`; expand from the root again.");

    private List<object> CallTree(QueryParams q, ViewTree tree, int offset, int limit, out int total)
    {
        var children = tree.Children(NodeOf(tree, q.ParentId)).ToArray();
        total = children.Length;
        return children.Skip(offset).Take(limit).Select(object (n) => Row(q, tree, n)).ToList();
    }

    /// <summary>Follows the heaviest child while it holds at least half of its parent's time.</summary>
    private List<object> HotPath(QueryParams q, ViewTree tree)
    {
        var path = new List<object>();
        var node = NodeOf(tree, q.ParentId);
        while (tree.Children(node) is { Length: > 0 } children && path.Count < 200)
        {
            var next = children[0];
            if (node >= 0 && tree.Inclusive[next].Us * 2 < tree.Inclusive[node].Us) break;
            path.Add(Row(q, tree, node = next));
        }
        return path;
    }

    private List<object> Lazy(QueryParams q, string key, ViewTree tree, int? method, bool callees, int offset, int limit, out int total)
    {
        var lazyKey = $"{key}|{method}|{callees}";
        var lazy = _lazy.FirstOrDefault(l => l.Key == lazyKey).Tree;
        if (lazy is null)
        {
            if (q.ParentId is not null) throw Bad("Unknown `parentId`; expand from the root again.");
            lazy = new LazyTree(tree, method, callees);
            if (_lazy.Count >= 4) _lazy.RemoveAt(0);
            _lazy.Add((lazyKey, lazy));
        }
        var list = q.ParentId is { } id
            ? lazy.Children(lazy.Find(id) ?? throw Bad("Unknown `parentId`; expand from the root again."))
            : lazy.Roots;
        total = list.Count;
        return list.Skip(offset).Take(limit).Select(object (n) => new CallTreeRow(
            n.Id, n.ParentId, n.Method, Method(n.Method, q), n.Inclusive.Count, n.Self.Count, Ms(n.Inclusive.Us), Ms(n.Self.Us), Wall,
            n.Inclusive.Wait, n.Inclusive.Native, Percent(n.Inclusive.Us, tree.Total.Us), Percent(n.Self.Us, tree.Total.Us),
            lazy.ChildCount(n), false)).ToList();
    }

    /// <summary>Boxes left to right. Children too narrow to draw are merged into one "N small frames" box.</summary>
    private List<object> Flame(QueryParams q, ViewTree tree)
    {
        var root = NodeOf(tree, q.ParentId);
        var whole = root < 0 ? tree.Total.Us : tree.Inclusive[root].Us;
        if (whole <= 0) return [];
        var max = q.Limit <= 0 ? DefaultFlameRows : Math.Min(q.Limit, MaxFlameRows);
        for (var minWidth = 0.0005; ; minWidth *= 2)
        {
            var rows = new List<object>();
            var bytes = 0;
            var pending = new Stack<(int Node, int Depth, long Start)>();

            void Box(FlameRow row)
            {
                rows.Add(row);
                bytes += 180 + row.Name.Length * 2;
            }

            void AddChildren(int node, int depth, long start)
            {
                var merged = default(Stat);
                var mergedCount = 0;
                foreach (var child in tree.Children(node))
                {
                    var s = tree.Inclusive[child];
                    if (s.Us < whole * minWidth)
                    {
                        merged.Add(s);
                        mergedCount++;
                        continue;
                    }
                    pending.Push((child, depth, start));
                    start += s.Us;
                }
                if (mergedCount > 0)
                    Box(new(0, depth, (double)start / whole, (double)merged.Us / whole, null, $"{mergedCount} small frames", merged.Count, Ms(merged.Us), mergedCount, FlameCategory.Other, 0));
            }

            if (root < 0) AddChildren(-1, 0, 0);
            else pending.Push((root, 0, 0));
            while (rows.Count <= max && bytes <= MaxFlameBytes && pending.TryPop(out var item))
            {
                var s = tree.Inclusive[item.Node];
                var m = tree.Method[item.Node];
                var name = data.Methods[m].Name;
                Box(new(item.Node + 1, item.Depth, (double)item.Start / whole, (double)s.Us / whole, m,
                    name.Length <= 200 ? name : name[..199] + "…", s.Count, Ms(s.Us), 0, CategoryOf(tree, item.Node, m, q), Ms(tree.Self[item.Node].Us)));
                AddChildren(item.Node, item.Depth + 1, item.Start);
            }
            if (rows.Count <= max && bytes <= MaxFlameBytes || minWidth > 1) return rows;
        }
    }

    private string CategoryOf(ViewTree tree, int node, int method, QueryParams q)
    {
        if (IsUser(method, q)) return FlameCategory.User;
        var self = tree.Self[node];
        if (self.Count > 0 && (self.Wait + self.Native) * 2 >= self.Count) return FlameCategory.Wait;
        var raw = data.Methods[method].RawName;
        return raw.StartsWith("System.GC.", StringComparison.Ordinal) || raw.Contains("GCHeap", StringComparison.Ordinal) ? FlameCategory.Gc : FlameCategory.Framework;
    }

    private List<object> Threads(QueryParams q, CancellationToken ct)
    {
        var all = q with { Threads = null, IncludeIdle = true };
        var shown = new Stat[data.Meta.Threads.Length];
        var idle = new long[shown.Length];
        var running = new long[shown.Length];
        ForEach(all, (in SampleRecord s) =>
        {
            if ((s.Flags & SampleRecord.Idle) != 0)
            {
                idle[s.Thread]++;
                if (!q.IncludeIdle) return;
            }
            shown[s.Thread].Add(in s);
            if (s.Kind == SampleKind.Running) running[s.Thread] += s.WeightUs;
        }, null, ct);
        return data.Meta.Threads.Select((t, i) => (t, i))
            .Where(x => shown[x.i].Count > 0)
            .OrderByDescending(x => x.t.IsUi).ThenByDescending(x => running[x.i]).ThenByDescending(x => shown[x.i].Us)
            .Take(500)
            .Select(object (x) => new ThreadRow(x.t.ThreadId, x.t.Role, x.t.IsUi, x.t.UiConfidence, x.t.IsThreadPool, x.t.IsMain,
                x.t.StartMs, x.t.EndMs, shown[x.i].Count, shown[x.i].Wait, shown[x.i].Native, idle[x.i], Ms(shown[x.i].Us), Ms(running[x.i])))
            .ToList();
    }

    /// <summary>Self time of one method by source line. A line of null = the offset is unknown.</summary>
    private List<object> Lines(QueryParams q, CancellationToken ct)
    {
        var method = int.TryParse(q.Filter, out var id) && id > CpuData.TruncatedMethod && id < data.Methods.Length ? id : throw Bad("`filter` must be a methodId.");
        var offsets = new Dictionary<int, Stat>();
        ForEach(q, (in SampleRecord s) =>
        {
            if (data.NodeMethod[s.Node] != method) return;
            var sum = offsets.GetValueOrDefault(s.IlOffset);
            sum.Add(in s);
            offsets[s.IlOffset] = sum;
        }, null, ct);
        var m = data.Methods[method];
        var lines = new Dictionary<(string?, int?), Stat>();
        foreach (var (il, stat) in offsets)
        {
            var at = symbols.ResolveOffset(m.ModulePath, m.Token, m.PdbGuid, q.OutputDirs, il);
            var key = (at?.File, at?.Line);
            var sum = lines.GetValueOrDefault(key);
            sum.Add(stat);
            lines[key] = sum;
        }
        var total = lines.Values.Sum(s => s.Us);
        return lines.OrderByDescending(l => l.Value.Us).Take(500)
            .Select(object (l) => new LineRow(l.Key.Item1, l.Key.Item2, l.Value.Count, Ms(l.Value.Us), Percent(l.Value.Us, total))).ToList();
    }

    /// <summary>
    /// Running samples per second for the UI thread, pool threads and the rest. Counted in small buckets, then reduced
    /// to at most 2 000 points keeping each group's minimum and maximum.
    /// </summary>
    private List<Series> Timeline(QueryParams q, CancellationToken ct)
    {
        var f = FilterOf(q);
        var from = f.FromUs / 1000.0;
        var to = Math.Min(q.Range?.ToMs ?? data.Meta.DurationMs, data.Meta.DurationMs);
        var width = Math.Max(100.0, (to - from) / 20_000);
        var count = Math.Max(1, (int)Math.Ceiling((to - from) / width));
        double[][] buckets = [new double[count], new double[count], new double[count]];
        ForEach(q with { Samples = "running" }, (in SampleRecord s) =>
        {
            var t = data.Meta.Threads[s.Thread];
            var i = Math.Clamp((int)((s.TimeUs / 1000.0 - from) / width), 0, count - 1);
            buckets[t.IsUi ? 0 : t.IsThreadPool ? 1 : 2][i] += 1000.0 / width;
        }, null, ct);
        string[] ids = ["cpu.ui", "cpu.pool", "cpu.other"], names = ["UI thread", "Thread pool", "Other threads"];
        return buckets.Select((values, k) =>
        {
            var (index, v) = Downsample.MinMax(values, MaxSeriesPoints);
            return new Series(ids[k], "count/s", $"{names[k]}: running samples per second", true,
                index.Select(i => Math.Round(from + i * width, 3)).ToArray(), v.Select(double? (x) => Math.Round(x, 2)).ToArray());
        }).ToList();
    }
}

public static class Downsample
{
    /// <summary>At most `max` points; every group contributes its minimum and maximum in time order.</summary>
    public static (int[] Index, double[] Values) MinMax(IReadOnlyList<double> values, int max)
    {
        if (values.Count <= max) return (Enumerable.Range(0, values.Count).ToArray(), values.ToArray());
        var groups = max / 2;
        var index = new List<int>(max);
        for (var g = 0; g < groups; g++)
        {
            int start = (int)((long)g * values.Count / groups), end = (int)((long)(g + 1) * values.Count / groups);
            int low = start, high = start;
            for (var i = start + 1; i < end; i++)
            {
                if (values[i] < values[low]) low = i;
                if (values[i] > values[high]) high = i;
            }
            index.Add(Math.Min(low, high));
            if (low != high) index.Add(Math.Max(low, high));
        }
        return ([.. index], index.Select(i => values[i]).ToArray());
    }
}

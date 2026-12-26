using System.Text.Json;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Symbols;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Analysis.Events;

/// <summary>Answers the non-CPU views of `query`. Not thread safe: the service serialises calls.</summary>
public sealed class RuntimeViews(CpuViews cpu, EventCache events, SymbolResolver symbols, string? sessionDir = null, int? processorCount = null)
{
    private const int MaxPoints = 2000, MaxStack = 20, MaxMarkersPerKind = 500;
    private CpuData Data => cpu.Data;
    private EventHeader H => events.Header;

    private static readonly HashSet<string> Views =
    [
        "gc.events", "alloc.types", "alloc.callsites", "alloc.large", "exceptions.group", "exceptions.list", "locks.list",
        "threads.list", "startup.summary", "counters.list", "counters.series", "ui.freezes", "timeline.series", "timeline.markers",
    ];

    public static bool Handles(string view) => Views.Contains(view);

    /// <summary>For the insight builder: the decoded events and the CPU views behind this object.</summary>
    public EventCache EventSource => events;
    public CpuViews CpuSource => cpu;

    public QueryResult Query(QueryParams q, CancellationToken ct)
    {
        var limit = q.Limit <= 0 ? 100 : Math.Min(q.Limit, 500);
        var offset = Math.Max(0, q.Offset);
        var from = Math.Max(0, q.Range?.FromMs ?? 0);
        var to = Math.Min(q.Range?.ToMs ?? Data.Meta.DurationMs, Data.Meta.DurationMs);
        to = Math.Max(from, to);
        IReadOnlyList<object> rows = [];
        IReadOnlyList<Series>? series = null;
        object? info = null;
        int? total = null;

        List<object> Page<T>(IReadOnlyList<T> all, Func<T, int, object> map)
        {
            total = all.Count;
            var page = new List<object>(Math.Min(limit, Math.Max(0, all.Count - offset)));
            for (var i = offset; i < all.Count && page.Count < limit; i++) page.Add(map(all[i], i));
            return page;
        }

        switch (q.View)
        {
            case "gc.events":
            {
                var gcs = H.Gcs.Where(g => g.StartMs >= from && g.StartMs <= to).ToList();
                info = GcSummary(gcs, from, to);
                series = GcSeries(gcs, from, to);
                rows = Page(q.Sort?.Key == "pause" ? gcs.OrderByDescending(g => g.PauseMs).ToList() : gcs, (g, _) => g);
                break;
            }
            case "alloc.types" or "alloc.callsites" or "alloc.large":
            {
                var all = events.Allocations.Where(a => a.TimeMs >= from && a.TimeMs <= to && Wanted(q, a.ThreadId)).ToList();
                var bytes = all.Sum(a => a.Bytes);
                info = new AllocInfo(H.AllocationSource, true, (long)bytes, all.Count,
                    to > from ? Math.Round(bytes / ((to - from) / 1000)) : null, H.Capped);
                if (q.View == "alloc.types")
                {
                    var types = all.GroupBy(a => a.Type).Select(g => (g.Key, Bytes: g.Sum(a => a.Bytes), Items: g.ToList()))
                        .Where(t => Matches(q, events.Text(t.Key))).OrderByDescending(t => t.Bytes).ToList();
                    rows = Page(types, (t, i) =>
                    {
                        var count = t.Items.Sum(a => a.Count);
                        var site = t.Items.GroupBy(a => Site(q, a.Node)).Where(g => g.Key >= 0).MaxBy(g => g.Sum(a => a.Bytes))?.Key;
                        return new AllocTypeRow(i + 1, events.Text(t.Key), (long)t.Bytes, double.IsNaN(count) ? null : (long)Math.Round(count),
                            t.Items.Count, Percent(t.Bytes, bytes), true, Method(q, site));
                    });
                }
                else if (q.View == "alloc.callsites")
                {
                    var sites = all.GroupBy(a => Site(q, a.Node)).Select(g => (g.Key, Bytes: g.Sum(a => a.Bytes), Items: g.ToList()))
                        .OrderByDescending(t => t.Bytes).ToList();
                    rows = Page(sites, (t, i) => new AllocSiteRow(i + 1, Method(q, t.Key), (long)t.Bytes, t.Items.Count, Percent(t.Bytes, bytes), true,
                        events.Text(t.Items.GroupBy(a => a.Type).MaxBy(g => g.Sum(a => a.Bytes))!.Key),
                        Stack(q, t.Items.GroupBy(a => a.Node).MaxBy(g => g.Sum(a => a.Bytes))!.Key)));
                }
                else
                {
                    rows = Page(all.Where(a => a.Large != 0).ToList(), (a, i) =>
                        new LargeAllocRow(i + 1, R(a.TimeMs), events.Text(a.Type), a.ObjectSize, a.ThreadId, Method(q, Site(q, a.Node))));
                }
                series = [Rate("alloc.rate", "bytes/s", "Estimated allocation rate", true, all.Select(a => (a.TimeMs, a.Bytes)), Grid(from, to, q.Points))];
                break;
            }
            case "exceptions.group" or "exceptions.list":
            {
                var all = events.Exceptions.Where(e => e.TimeMs >= from && e.TimeMs <= to && Wanted(q, e.ThreadId) && Matches(q, events.Text(e.Type))).ToList();
                var groups = all.GroupBy(e => (e.Type, Site: Site(q, e.Node))).OrderByDescending(g => g.Count()).ThenBy(g => g.Key.Type).ToList();
                info = new ExceptionInfo(q.Range is null && q.Threads is null && q.Filter is null ? H.ExceptionTotal : all.Count, all.Count, groups.Count, true, H.Capped);
                if (q.View == "exceptions.group")
                    rows = Page(groups, (g, i) =>
                    {
                        var first = g.First();
                        var method = Method(q, g.Key.Site);
                        var (file, line) = Source(method, g.Key.Site, first.Node, first.SiteIl);
                        return new ExceptionGroupRow(i + 1, events.Text(g.Key.Type), events.Text(first.Message), g.Count(), R(first.TimeMs),
                            R(g.Last().TimeMs), method, file, line);
                    });
                else
                    rows = Page(all, (e, i) =>
                    {
                        var site = Site(q, e.Node);
                        var method = Method(q, site);
                        var (file, line) = Source(method, site, e.Node, e.SiteIl);
                        return new ExceptionRow(i + 1, R(e.TimeMs), e.ThreadId, events.Text(e.Type), events.Text(e.Message), method, file, line);
                    });
                series = [Rate("exceptions", "count/s", "Exceptions thrown per second", false, all.Select(e => (e.TimeMs, 1.0)), Grid(from, to, q.Points))];
                break;
            }
            case "locks.list":
            {
                var all = events.Contentions.Where(c => c.StartMs + c.DurationMs >= from && c.StartMs <= to && Wanted(q, c.ThreadId)).ToList();
                var sites = all.GroupBy(c => Site(q, c.Node)).OrderByDescending(g => g.Sum(c => c.DurationMs)).ToList();
                info = new LockInfo(all.Count, R(all.Sum(c => c.DurationMs)), all.GroupBy(c => c.ThreadId)
                    .Select(g => new LockThread(g.Key, g.Count(), R(g.Sum(c => c.DurationMs)))).OrderByDescending(t => t.WaitMs).Take(100).ToList(), H.Capped);
                var measured = sites.Select(g =>
                {
                    var first = g.First();
                    var method = Method(q, g.Key);
                    var (file, line) = Source(method, g.Key, first.Node, first.SiteIl);
                    var owner = g.Where(c => c.OwnerThreadId != 0).GroupBy(c => c.OwnerThreadId).MaxBy(o => o.Count())?.Key;
                    return new LockRow(0, g.Count(), R(g.Sum(c => c.DurationMs)), R(g.Max(c => c.DurationMs)), method, file, line, owner,
                        g.Select(c => c.ThreadId).Distinct().Count());
                });
                var lockRows = measured.Concat(SampledLockWaits(q, from, to, ct)).ToList();
                rows = Page(lockRows, (r, i) => r with { Id = i + 1 });
                break;
            }
            case "threads.list":
            {
                var threads = Threads(q, from, to, ct);
                info = new PoolInfo(FindStarvation(), threads.Count);
                rows = Page(threads, (t, _) => t);
                var grid = Grid(from, to, q.Points);
                series =
                [
                    Step("pool.threads", "count", "Thread pool: worker thread goal", H.PoolAdjustments.Select(a => (a.TMs, (double)a.Threads)), grid),
                    Step("pool.active", "count", "Thread pool: working threads", H.PoolActive.Select(a => (a.TMs, (double)a.Active)), grid),
                    Counter("threadpool-queue-length", "pool.queue", "count", "Thread pool: queued work items", grid),
                ];
                break;
            }
            case "startup.summary":
            {
                var loads = H.Assemblies.Where(a => a.DurationMs is not null).ToList();
                // No lookup events (older cache, or a profile without them) = unknown, not zero.
                long? precompiled = H.PrecompiledMethods > 0 ? H.PrecompiledMethods : null;
                info = new StartupInfo(H.TimeToMainMs, H.JittedMethods, H.JitTimed > 0 ? R(H.JitTotalMs) : null, H.JitTimed, precompiled,
                    precompiled is { } r2r ? Percent(r2r, H.JittedMethods + r2r) : null, H.Assemblies.Count,
                    loads.Count > 0 ? R(loads.Sum(a => a.DurationMs!.Value)) : null, loads.OrderByDescending(a => a.DurationMs).Take(20).ToList());
                rows = Page(H.SlowestJit, (j, _) => new JitRow(j.Name, j.Module, R(j.StartMs), R(j.DurationMs)));
                break;
            }
            case "counters.list":
                rows = Page(H.Counters, (c, _) =>
                {
                    var v = c.Points.Where(p => p.TMs >= from && p.TMs <= to).Select(p => c.IsRate ? p.Value / p.IntervalSec : p.Value).ToList();
                    return new CounterRow(c.Name, c.DisplayName, c.IsRate ? c.Units + "/s" : c.Units, v.Count,
                        v.Count > 0 ? R(v.Min()) : null, v.Count > 0 ? R(v.Average()) : null, v.Count > 0 ? R(v.Max()) : null, v.Count > 0 ? R(v[^1]) : null);
                });
                break;
            case "counters.series":
            {
                var names = q.Filter?.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries) ?? [];
                if (names.Length is 0 or > 16) throw new ProtocolException("E_BAD_REQUEST", "`filter` takes 1 to 16 counter names.");
                var grid = Grid(from, to, q.Points);
                series = names.Where(n => H.Counters.Any(c => c.Name == n)).Select(n =>
                {
                    var c = H.Counters.First(c => c.Name == n);
                    return Counter(n, n, c.IsRate ? c.Units + "/s" : c.Units, c.DisplayName, grid);
                }).ToList();
                break;
            }
            case "ui.freezes":
            {
                var threshold = q.ThresholdMs is { } t ? Math.Clamp(t, FreezeDetector.JankyMs, 60_000) : FreezeDetector.DefaultThresholdMs;
                var (found, startup, threads) = Freezes(q, threshold, ct);
                var inRange = found.Where(f => f.Freeze.StartMs + f.Freeze.DurationMs >= from && f.Freeze.StartMs <= to).ToList();
                info = new FreezeInfo(threshold, inRange.Count(f => f.Freeze.Severity == "janky"), inRange.Count(f => f.Freeze.Severity == "freeze"),
                    inRange.Count(f => f.Freeze.Severity == "hang"), R(startup), threads);
                rows = Page(inRange, (x, i) =>
                {
                    var f = x.Freeze;
                    var culprit = Method(q, f.CulpritMethod);
                    return new FreezeRow(i + 1, R(f.StartMs), R(f.DurationMs), Data.Meta.MedianIntervalMs, x.ThreadId, f.Severity, f.Kind,
                        f.Confidence, true, f.Ongoing, culprit, culprit?.File, culprit?.Line, Method(q, f.LeafMethod), Stack(q, f.Node),
                        f.Samples, R(f.GcPauseMs), R(f.LockWaitMs));
                });
                break;
            }
            case "timeline.series":
                series = Timeline(q, from, to, ct);
                break;
            case "timeline.markers":
                rows = Page(Markers(q, from, to, ct), (m, _) => m);
                break;
            default: throw new ProtocolException("E_NOT_IMPLEMENTED", $"View `{q.View}` is not implemented.");
        }

        var meta = Data.Meta;
        var summary = new CpuSummary(q.Samples ?? "all", 0, 0, 0, 0, 0, 0, meta.TruncatedStacks, meta.MedianIntervalMs, meta.DurationMs, meta.Gaps, meta.Capped);
        return new(q.View, total ?? rows.Count, total is null ? 0 : offset, rows, series, "wall", meta.LostEvents,
            meta.LostEvents > 0 || meta.Capped || H.Capped, summary) { Info = info };
    }

    // ---- stacks and methods

    private bool IsUser(int method, QueryParams q)
    {
        if (method <= CpuData.TruncatedMethod) return false;
        var m = Data.Methods[method];
        return q.UserModules is { Length: > 0 }
            ? q.UserModules.Any(u => string.Equals(u.EndsWith(".dll", StringComparison.OrdinalIgnoreCase) ? u[..^4] : u, m.Module, StringComparison.OrdinalIgnoreCase))
            : !m.IsFramework;
    }

    /// <summary>The method an event is blamed on: the first user frame, else the first frame that is not exception plumbing.</summary>
    private int Site(QueryParams q, int node)
    {
        for (var n = node; n >= 0; n = Data.NodeParent[n])
            if (IsUser(Data.NodeMethod[n], q)) return Data.NodeMethod[n];
        for (var n = node; n >= 0; n = Data.NodeParent[n])
        {
            var m = Data.Methods[Data.NodeMethod[n]];
            if (Data.NodeMethod[n] > CpuData.TruncatedMethod && !m.RawName.Contains("System.Runtime.EH", StringComparison.Ordinal)) return Data.NodeMethod[n];
        }
        return -1;
    }

    private MethodDto? Method(QueryParams q, int? id) =>
        id is >= 0 && id < Data.Methods.Length ? cpu.Method(id.Value, IsUser(id.Value, q), q.OutputDirs) : null;

    private List<MethodDto> Stack(QueryParams q, int node)
    {
        var stack = new List<MethodDto>();
        for (var n = node; n >= 0 && stack.Count < MaxStack; n = Data.NodeParent[n]) stack.Add(Method(q, Data.NodeMethod[n])!);
        return stack;
    }

    /// <summary>The exact line of the event when the IL offset belongs to the blamed method, else the method's line.</summary>
    private (string? File, int? Line) Source(MethodDto? method, int site, int node, int siteIl)
    {
        if (method is null) return (null, null);
        var first = -1; // the frame the builder took the IL offset from
        for (var n = node; n >= 0 && first < 0; n = Data.NodeParent[n])
            if (Data.NodeMethod[n] > CpuData.TruncatedMethod && !Data.Methods[Data.NodeMethod[n]].IsFramework) first = Data.NodeMethod[n];
        if (first == site && site >= 0)
        {
            var m = Data.Methods[site];
            if (symbols.ResolveOffset(m.ModulePath, m.Token, m.PdbGuid, null, siteIl) is { } at) return (at.File, at.Line);
        }
        return (method.File, method.Line);
    }

    private static bool Wanted(QueryParams q, int threadId) => q.Threads is not { Length: > 0 } || q.Threads.Contains(threadId);
    private static bool Matches(QueryParams q, string text) => q.Filter is not { Length: > 0 } || text.Contains(q.Filter, StringComparison.OrdinalIgnoreCase);
    private static double R(double v) => Math.Round(v, 3);
    private static double Percent(double part, double whole) => whole <= 0 ? 0 : Math.Round(100 * part / whole, 2);

    // ---- series

    private readonly record struct TimeGrid(double From, double Width, int Count)
    {
        public double[] Times
        {
            get
            {
                var t = new double[Count];
                for (var i = 0; i < t.Length; i++) t[i] = R(From + i * Width);
                return t;
            }
        }

        public int Bucket(double t) => Math.Clamp((int)((t - From) / Width), 0, Count - 1);
    }

    private static TimeGrid Grid(double from, double to, int? points)
    {
        var max = points is > 0 ? Math.Min(points.Value, MaxPoints) : 1000;
        var width = Math.Max(10, (to - from) / max);
        return new(from, width, Math.Clamp((int)Math.Ceiling((to - from) / width - 1e-9), 1, max));
    }

    /// <summary>Sum per bucket, as a rate. A burst stays visible at every zoom: nothing is skipped.</summary>
    private static Series Rate(string id, string unit, string label, bool estimate, IEnumerable<(double T, double Amount)> items, TimeGrid grid)
    {
        var v = new double[grid.Count];
        var end = grid.From + grid.Count * grid.Width;
        foreach (var (t, amount) in items)
            if (t >= grid.From && t <= end) v[grid.Bucket(t)] += amount * 1000 / grid.Width;
        return new(id, unit, label, estimate, grid.Times, v.Select(double? (x) => Math.Round(x, 2)).ToArray());
    }

    /// <summary>A value that holds until the next point; each bucket keeps the minimum and maximum it saw.</summary>
    private static Series Step(string id, string unit, string label, IEnumerable<(double T, double V)> points, TimeGrid grid)
    {
        double?[] max = new double?[grid.Count], min = new double?[grid.Count];
        var list = points.OrderBy(p => p.T).ToList();
        double? held = null;
        var next = 0;
        for (var i = 0; i < grid.Count; i++)
        {
            var (lo, hi) = (held, held);
            while (next < list.Count && list[next].T < grid.From + (i + 1) * grid.Width)
            {
                held = list[next++].V;
                if (list[next - 1].T < grid.From) { (lo, hi) = (held, held); continue; }
                lo = lo is null ? held : Math.Min(lo.Value, held.Value);
                hi = hi is null ? held : Math.Max(hi.Value, held.Value);
            }
            (min[i], max[i]) = (lo, hi);
        }
        return new(id, unit, label, false, grid.Times, max) { Min = min };
    }

    /// <summary>A counter value describes the interval that ends at its timestamp.</summary>
    private Series Counter(string name, string id, string unit, string label, TimeGrid grid)
    {
        double?[] max = new double?[grid.Count], min = new double?[grid.Count];
        var counter = H.Counters.FirstOrDefault(c => c.Name == name);
        foreach (var p in counter?.Points ?? [])
        {
            var value = counter!.IsRate ? p.Value / p.IntervalSec : p.Value;
            var start = p.TMs - p.IntervalSec * 1000;
            if (p.TMs < grid.From || start > grid.From + grid.Count * grid.Width) continue;
            var last = Math.Max(grid.Bucket(start), grid.Bucket(p.TMs - 1e-6));
            for (var i = grid.Bucket(start); i <= last; i++)
            {
                max[i] = max[i] is { } hi ? Math.Max(hi, value) : value;
                min[i] = min[i] is { } lo ? Math.Min(lo, value) : value;
            }
        }
        return new(id, unit, label, false, grid.Times, max) { Min = min };
    }

    private List<Series> Timeline(QueryParams q, double from, double to, CancellationToken ct)
    {
        var grid = Grid(from, to, q.Points);
        double[][] running = [new double[grid.Count], new double[grid.Count], new double[grid.Count]];
        var seen = 0;
        Data.ForEachSample((long)(from * 1000), (long)(to * 1000), (in SampleRecord s) =>
        {
            if ((++seen & 0xFFFF) == 0) ct.ThrowIfCancellationRequested();
            if (s.Kind != SampleKind.Running || !Wanted(q, Data.Meta.Threads[s.Thread].ThreadId)) return;
            var t = Data.Meta.Threads[s.Thread];
            running[t.IsUi ? 0 : t.IsThreadPool ? 1 : 2][grid.Bucket(s.TimeUs / 1000.0)] += 1000.0 / grid.Width;
        });
        string[] ids = ["cpu.ui", "cpu.pool", "cpu.other"], names = ["UI thread", "Thread pool", "Other threads"];
        var series = running.Select((v, k) => new Series(ids[k], "count/s", names[k] + ": running samples per second", true, grid.Times,
            v.Select(double? (x) => Math.Round(x, 2)).ToArray())).ToList();
        series.Add(Counter("cpu-usage", "cpu", "%", "CPU usage", grid));
        series.Add(Counter("working-set", "workingSet", "bytes", "Working set (memory in RAM)", grid));
        series.Add(Counter("gc-heap-size", "gcHeap", "bytes", "Managed heap size", grid));
        series.Add(Counter("gc-committed", "gcCommitted", "bytes", "Memory committed by the GC", grid));
        series.Add(Counter("threadpool-thread-count", "threads", "count", "Thread pool threads", grid));
        series.Add(Rate("allocRate", "bytes/s", "Estimated allocation rate", true, events.Allocations.Select(a => (a.TimeMs, a.Bytes)), grid));
        series.Add(Rate("exceptions", "count/s", "Exceptions per second", false, events.Exceptions.Select(e => (e.TimeMs, 1.0)), grid));
        series.Add(Rate("contentions", "count/s", "Lock waits per second", false, events.Contentions.Select(c => (c.StartMs, 1.0)), grid));
        return series;
    }

    private List<MarkerRow> Markers(QueryParams q, double from, double to, CancellationToken ct)
    {
        var all = new List<MarkerRow>();
        void Add(string kind, IEnumerable<(double Start, double Duration, string Label)> items)
        {
            var list = items.Where(m => m.Start + m.Duration >= from && m.Start <= to).ToList();
            if (list.Count <= MaxMarkersPerKind)
            {
                all.AddRange(list.Select(m => new MarkerRow(kind, R(m.Start), R(m.Duration), 1, m.Label)));
                return;
            }
            var grid = Grid(from, to, MaxMarkersPerKind);
            all.AddRange(list.GroupBy(m => grid.Bucket(m.Start)).Select(g =>
            {
                var longest = g.MaxBy(m => m.Duration);
                return new MarkerRow(kind, R(g.Min(m => m.Start)), R(longest.Duration), g.Count(), longest.Label);
            }));
        }

        var generations = new Dictionary<long, int>();
        foreach (var g in H.Gcs) generations[g.Index] = g.Generation;
        Add("gc", H.Pauses.Select(p => (p.StartMs, p.DurationMs, generations.TryGetValue(p.GcIndex, out var gen) ? $"GC gen{gen}" : "GC")));
        Add("exception", events.Exceptions.Select(e => (e.TimeMs, 0.0, events.Text(e.Type))));
        Add("contention", events.Contentions.Select(c => (c.StartMs, c.DurationMs, "Lock wait")));
        Add("freeze", Freezes(q, FreezeDetector.DefaultThresholdMs, ct).Found.Select(f => (f.Freeze.StartMs, f.Freeze.DurationMs, f.Freeze.Kind)));
        foreach (var group in SessionMarkers().GroupBy(m => m.Kind))
            Add(group.Key, group.Select(m => (m.StartMs, m.DurationMs, m.Label)));
        return [.. all.OrderBy(m => m.StartMs)];
    }

    /// <summary>Bookmarks and snapshot points the IDE wrote into `markers.json` of the session.</summary>
    private IReadOnlyList<MarkerRow> SessionMarkers()
    {
        if (sessionDir is null) return [];
        var path = Path.Combine(sessionDir, "markers.json");
        try
        {
            if (!File.Exists(path) || new FileInfo(path).Length > 1 << 20) return [];
            var markers = JsonSerializer.Deserialize<List<MarkerRow>>(File.ReadAllText(path), Json.Options) ?? [];
            return markers.Where(m => m?.Kind is "bookmark" or "snapshot")
                .Select(m => m with { Label = (m.Label ?? "")[..Math.Min(m.Label?.Length ?? 0, 200)], Count = 1 }).ToList();
        }
        catch (Exception e) when (e is IOException or JsonException or UnauthorizedAccessException) { return []; }
    }

    // ---- threads, thread pool, freezes

    private List<ThreadListRow> Threads(QueryParams q, double from, double to, CancellationToken ct)
    {
        var meta = Data.Meta.Threads;
        var counts = new long[meta.Length, 3];
        var seen = 0;
        Data.ForEachSample((long)(from * 1000), (long)(to * 1000), (in SampleRecord s) =>
        {
            if ((++seen & 0xFFFF) == 0) ct.ThrowIfCancellationRequested();
            counts[s.Thread, (int)s.Kind]++;
        });
        var waits = events.Contentions.Where(c => c.StartMs + c.DurationMs >= from && c.StartMs <= to)
            .GroupBy(c => c.ThreadId).ToDictionary(g => g.Key, g => g.Sum(c => c.DurationMs));
        var thrown = events.Exceptions.Where(e => e.TimeMs >= from && e.TimeMs <= to).GroupBy(e => e.ThreadId).ToDictionary(g => g.Key, g => (long)g.Count());
        var rows = new List<ThreadListRow>();
        for (var i = 0; i < meta.Length; i++)
        {
            var t = meta[i];
            var total = counts[i, 0] + counts[i, 1] + counts[i, 2];
            if (total == 0 || !Wanted(q, t.ThreadId)) continue;
            // The runtime's events carry no thread names: the role is all we know.
            rows.Add(new(t.ThreadId, null, t.Role, t.IsUi, t.IsThreadPool, t.StartMs, t.EndMs, total, Percent(counts[i, 0], total),
                Percent(counts[i, 1], total), Percent(counts[i, 2], total), R(waits.GetValueOrDefault(t.ThreadId)), thrown.GetValueOrDefault(t.ThreadId)));
        }
        return [.. rows.OrderByDescending(r => r.IsUi).ThenByDescending(r => r.RunningPercent * r.Samples)];
    }

    public Starvation FindStarvation()
    {
        var cores = processorCount ?? Environment.ProcessorCount;
        // HillClimbing reasons: 6 = Starvation, 8 = CooperativeBlocking (a pool thread blocked on a Task).
        var starved = H.PoolAdjustments.Where(a => a.Reason == 6).ToList();
        var blocking = H.PoolAdjustments.Where(a => a.Reason == 8 && a.Threads >= Math.Max(cores * 2, cores + 3)).ToList();
        var queue = H.Counters.FirstOrDefault(c => c.Name == "threadpool-queue-length")?.Points;
        var suspected = starved.Count > 0 || blocking.Count > 0;
        double? first = suspected ? starved.Concat(blocking).Min(a => a.TMs) : null;
        return new(suspected, starved.Count, blocking.Count,
            H.PoolAdjustments.Count > 0 ? H.PoolAdjustments.Max(a => a.Threads) : null,
            queue is { Count: > 0 } ? (int)queue.Max(p => p.Value) : null, first,
            starved.Count > 0 ? "The runtime added threads because queued work was not starting."
            : blocking.Count > 0 ? "Pool threads blocked on tasks and the pool had to grow far beyond the number of processors."
            : "No sign of starvation in this recording.");
    }

    private (List<(DetectedFreeze Freeze, int ThreadId)> Found, double StartupBusyMs, int[] Threads) Freezes(QueryParams q, double threshold, CancellationToken ct)
    {
        var meta = Data.Meta.Threads;
        var watched = meta.Select((t, i) => (t, i))
            .Where(x => q.Threads is { Length: > 0 } ? q.Threads.Contains(x.t.ThreadId) : x.t.IsUi).Select(x => x.i).Take(8).ToArray();
        var perThread = watched.ToDictionary(i => i, _ => new List<FreezeSample>());
        if (watched.Length > 0)
        {
            var seen = 0;
            Data.ForEachSample(0, long.MaxValue, (in SampleRecord s) =>
            {
                if ((++seen & 0xFFFF) == 0) ct.ThrowIfCancellationRequested();
                if (perThread.TryGetValue(s.Thread, out var list))
                    list.Add(new(s.TimeUs / 1000.0, s.Node, s.Kind == SampleKind.Running, (s.Flags & SampleRecord.Idle) != 0));
            });
        }
        var cache = new Dictionary<int, Frame[]>();
        IReadOnlyList<Frame> Frames(int node)
        {
            if (cache.TryGetValue(node, out var frames)) return frames;
            var list = new List<Frame>();
            for (var n = node; n >= 0; n = Data.NodeParent[n])
            {
                var m = Data.NodeMethod[n];
                list.Add(new(m, MethodNames.Key(Data.Methods[m].RawName), IsUser(m, q)));
            }
            return cache[node] = [.. list];
        }
        var pauses = H.Pauses.Select(p => new FreezeWindow(p.StartMs, p.DurationMs)).ToList();
        var found = new List<(DetectedFreeze, int)>();
        double startup = 0;
        foreach (var index in watched)
        {
            var thread = meta[index];
            var locks = events.Contentions.Where(c => c.ThreadId == thread.ThreadId).Select(c => new FreezeWindow(c.StartMs, c.DurationMs)).ToList();
            var result = FreezeDetector.Detect(perThread[index], Frames, Data.Meta.MedianIntervalMs, pauses, locks, thread.IsUi, Data.Meta.DurationMs, threshold);
            found.AddRange(result.Freezes.Select(f => (f, thread.ThreadId)));
            startup = Math.Max(startup, result.StartupBusyMs);
        }
        return ([.. found.OrderBy(f => f.Item1.StartMs)], startup, watched.Select(i => meta[i].ThreadId).ToArray());
    }

    /// <summary>
    /// SemaphoreSlim, ReaderWriterLockSlim, Mutex, wait handles and others raise no contention event, so the freeze
    /// detector finds them from stacks only. They are listed here too, marked as estimates, so both pages agree.
    /// </summary>
    private IEnumerable<LockRow> SampledLockWaits(QueryParams q, double from, double to, CancellationToken ct) =>
        Freezes(q, FreezeDetector.DefaultThresholdMs, ct).Found
            .Where(x => x.Freeze.Kind == "lock" && x.Freeze.LockWaitMs < x.Freeze.DurationMs / 2
                && x.Freeze.StartMs + x.Freeze.DurationMs >= from && x.Freeze.StartMs <= to && Wanted(q, x.ThreadId))
            .GroupBy(x => x.Freeze.CulpritMethod ?? x.Freeze.LeafMethod)
            .Select(g =>
            {
                var method = Method(q, g.Key);
                return new LockRow(0, g.Count(), R(g.Sum(x => x.Freeze.DurationMs)), R(g.Max(x => x.Freeze.DurationMs)), method,
                    method?.File, method?.Line, null, g.Select(x => x.ThreadId).Distinct().Count(), Estimated: true);
            })
            .OrderByDescending(r => r.TotalWaitMs);

    // ---- GC

    private GcInfo GcSummary(List<GcRecord> gcs, double from, double to)
    {
        var pauses = H.Pauses.Where(p => p.StartMs >= from && p.StartMs <= to).Select(p => p.DurationMs).Order().ToArray();
        double At(double share) => pauses.Length == 0 ? 0 : R(pauses[Math.Clamp((int)Math.Ceiling(share * pauses.Length) - 1, 0, pauses.Length - 1)]);
        double[] edges = [0, 1, 5, 10, 20, 50, 100, 200];
        var histogram = edges.Select((low, i) =>
        {
            double? high = i + 1 < edges.Length ? edges[i + 1] : null;
            return new PauseBucket(low, high, pauses.Count(p => p >= low && (high is null || p < high)));
        }).ToList();
        var committed = H.Counters.FirstOrDefault(c => c.Name == "gc-committed")?.Points;
        return new(gcs.Count, gcs.Count(g => g.Generation == 0), gcs.Count(g => g.Generation == 1), gcs.Count(g => g.Generation == 2),
            gcs.Count(g => g.Reason.StartsWith("Induced", StringComparison.Ordinal)), R(pauses.Sum()), At(0.5), At(0.95), At(1),
            to > from ? Percent(pauses.Sum(), to - from) : 0,
            gcs.Select(g => Math.Max(g.HeapAfterBytes ?? 0, g.HeapBeforeBytes ?? 0)).Where(b => b > 0).DefaultIfEmpty().Max() is > 0 and var max ? max : null,
            committed is { Count: > 0 } ? (long)committed.Max(p => p.Value) : null, histogram);
    }

    private List<Series> GcSeries(List<GcRecord> gcs, double from, double to)
    {
        var grid = Grid(from, to, null);
        string[] generations = ["gen0", "gen1", "gen2", "loh", "poh"];
        var series = generations.Select((name, i) => Step("gc.size." + name, "bytes", "Heap size after GC: " + name.ToUpperInvariant(),
            gcs.Where(g => g.SizeAfter is not null).Select(g => (g.StartMs, (double)g.SizeAfter![i])), grid)).ToList();
        for (var gen = 0; gen < 3; gen++)
            series.Add(Rate("gc.count.gen" + gen, "count/s", $"Gen{gen} collections per second", false,
                gcs.Where(g => g.Generation == gen).Select(g => (g.StartMs, 1.0)), grid));
        var paused = new double[grid.Count];
        foreach (var p in H.Pauses)
            for (var t = Math.Max(p.StartMs, from); t < Math.Min(p.StartMs + p.DurationMs, to);)
            {
                var i = grid.Bucket(t);
                var end = Math.Min(grid.From + (i + 1) * grid.Width, p.StartMs + p.DurationMs);
                if (end <= t) end = t + grid.Width;
                paused[i] += Math.Min(end, p.StartMs + p.DurationMs) - t;
                t = end;
            }
        series.Add(new("gc.timeInGc", "%", "Time the app was paused for GC", false, grid.Times,
            paused.Select(double? (x) => Math.Round(Math.Min(100, 100 * x / grid.Width), 2)).ToArray()));
        return series;
    }
}

using System.Text.Json;
using System.Text.RegularExpressions;
using ProfilerHost.Core.Analysis.Cpu;
using ProfilerHost.Core.Analysis.Events;
using ProfilerHost.Core.Heap;
using ProfilerHost.Core.Protocol;
using ProfilerHost.Core.Store;

namespace ProfilerHost.Core.Insights;

/// <summary>Reads everything the rules need from the analysis caches of one session (cheap: aggregated queries only).</summary>
public static partial class InsightInputBuilder
{
    [GeneratedRegex("\"([^\"]+\\.dll)\"|(\\S+\\.dll)", RegexOptions.IgnoreCase)]
    private static partial Regex DllInCommandLine();

    public static InsightInput Build(RuntimeViews rv, SessionInfo session, InsightsParams p, CancellationToken ct)
    {
        var cpu = rv.CpuSource;
        var events = rv.EventSource;
        var meta = cpu.Data.Meta;
        var duration = meta.DurationMs > 0 ? meta.DurationMs : session.DurationMs;

        var baseQuery = new QueryParams
        {
            SessionId = p.SessionId, SessionsDir = p.SessionsDir, WorkspaceKey = p.WorkspaceKey, UserModules = p.UserModules, OutputDirs = p.OutputDirs, Limit = 100,
        };
        QueryResult Runtime(string view, int limit, Func<QueryParams, QueryParams>? tweak = null)
        {
            var q = baseQuery with { View = view, Limit = limit };
            return rv.Query(tweak is null ? q : tweak(q), ct);
        }
        static List<T> Rows<T>(QueryResult r) => r.Rows.OfType<T>().ToList();

        var points = (int)Math.Clamp(Math.Ceiling(duration / 1000), 5, 2000);
        var series = Runtime("timeline.series", 1, q => q with { Points = points }).Series;
        var all = cpu.SummaryOf(baseQuery with { View = "cpu.hotspots", Samples = "all" }, ct);
        var hot = cpu.Query(baseQuery with { View = "cpu.hotspots", Samples = "running", CollapseExternal = true, Limit = 25 }, ct);
        var threads = Runtime("threads.list", 100);
        var freezes = Runtime("ui.freezes", 200, q => q with { ThresholdMs = FreezeDetector.JankyMs });
        var alloc = Runtime("alloc.types", 10);
        var exceptions = Runtime("exceptions.group", 20);
        var locks = Runtime("locks.list", 10);
        var startup = Runtime("startup.summary", 1);
        var hasUi = Rows<ThreadListRow>(threads).Any(t => t.IsUi);
        var sampled = session.Profile != "memory" && all.TotalSamples > 0;
        var configuration = session.Target.Configuration;
        var seen = all.TotalSamples + events.Header.Gcs.Count + events.Exceptions.Length + events.Contentions.Length + events.Allocations.Length;

        return new InsightInput
        {
            SessionId = p.SessionId,
            Profile = session.Profile,
            DurationMs = duration,
            Configuration = string.IsNullOrEmpty(configuration) ? "unknown" : configuration,
            RuntimeVersion = session.Target.RuntimeVersion,
            Arch = session.Target.Arch,
            Tfm = session.Target.Tfm,
            ServerGc = ReadServerGc(session.Target),
            IsDesktopApp = hasUi || (session.Target.Tfm?.Contains("windows", StringComparison.OrdinalIgnoreCase) ?? false),
            LostEvents = Math.Max(session.LostEvents ?? 0, meta.LostEvents),
            EventsSeen = seen,
            Partial = session.Partial || meta.Capped || events.Header.Capped,
            Truncated = session.Truncated || session.LimitHit == "fileSize",
            HasSamples = sampled,
            Gc = Runtime("gc.events", 1).Info as GcInfo,
            Gcs = events.Header.Gcs,
            Alloc = alloc.Info as AllocInfo,
            AllocTypes = Rows<AllocTypeRow>(alloc),
            LargeAllocs = Rows<LargeAllocRow>(Runtime("alloc.large", 500)),
            Exceptions = exceptions.Info as ExceptionInfo,
            ExceptionGroups = Rows<ExceptionGroupRow>(exceptions),
            Locks = locks.Info as LockInfo,
            LockRows = Rows<LockRow>(locks),
            Threads = Rows<ThreadListRow>(threads),
            Starvation = (threads.Info as PoolInfo)?.Starvation,
            Startup = startup.Info as StartupInfo,
            FreezeInfo = sampled ? freezes.Info as FreezeInfo : null,
            Freezes = sampled ? Rows<FreezeRow>(freezes) : [],
            Cpu = all,
            HotSpots = sampled ? Rows<HotSpotRow>(hot) : [],
            CpuPercent = Bucket(series, "cpu", true, duration),
            AllocBytesPerSec = Bucket(series, "allocRate", false, duration),
            ExceptionsPerSec = Bucket(series, "exceptions", false, duration),
            WorkingSet = Bucket(series, "workingSet", true, duration),
            GcHeap = Bucket(series, "gcHeap", true, duration),
        };
    }

    private static Bucketed Bucket(IReadOnlyList<Series>? list, string id, bool level, double duration)
    {
        var s = list?.FirstOrDefault(x => x.Id == id);
        if (s is null || s.V.Length == 0) return Bucketed.Empty;
        var step = s.T.Length > 1 ? s.T[1] - s.T[0] : duration;
        return new Bucketed(step > 0 ? step : 1000, s.V.Select(v => v ?? (level ? double.NaN : 0)).ToArray());
    }

    /// <summary>`System.GC.Server` from the app's runtimeconfig.json; false when the file has no such setting, null when no file was found.</summary>
    public static bool? ReadServerGc(TargetInfo target)
    {
        try
        {
            string? dll = null;
            if (!string.IsNullOrEmpty(target.ExePath) && !Path.GetFileNameWithoutExtension(target.ExePath).Equals("dotnet", StringComparison.OrdinalIgnoreCase))
                dll = target.ExePath;
            else if (target.CommandLine is { Length: > 0 } cmd && DllInCommandLine().Match(cmd) is { Success: true } m)
                dll = m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Value;
            if (string.IsNullOrEmpty(dll)) return null;
            var config = Path.ChangeExtension(dll, null) + ".runtimeconfig.json";
            if (!File.Exists(config)) return null;
            using var doc = JsonDocument.Parse(File.ReadAllBytes(config));
            if (doc.RootElement.TryGetProperty("runtimeOptions", out var o) && o.TryGetProperty("configProperties", out var c) && c.TryGetProperty("System.GC.Server", out var v))
                return v.ValueKind == JsonValueKind.True ? true : v.ValueKind == JsonValueKind.False ? false : null;
            return false;
        }
        catch (Exception e) when (e is IOException or JsonException or ArgumentException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>Adds the memory results of one snapshot (a graph analysis, so only when the user asked for it).</summary>
    public static async Task AddSnapshotAsync(InsightInput input, SnapshotService heap, InsightsParams p, long requestId, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(p.SnapshotId)) return;
        var hp = new HeapParams { SessionsDir = p.SessionsDir, WorkspaceKey = p.WorkspaceKey, SessionId = p.SessionId, SnapshotId = p.SnapshotId, UserModules = p.UserModules, Limit = 10 };
        try
        {
            if (await heap.QueryAsync("heap.summary", hp, ct, requestId).ConfigureAwait(false) is HeapSummaryResult summary)
            {
                input.TopTypes = summary.TopTypes.Select(t => new TopHeapType(t.Type, t.Bytes, t.Percent, t.IsUserType)).ToList();
                input.DuplicateStringBytes = summary.Strings.Duplicates.Sum(d => d.WastedBytes);
            }
            if (await heap.QueryAsync("heap.findings", hp, ct, requestId).ConfigureAwait(false) is HeapFindingsResult found)
            {
                input.HeapFindings = found.Findings;
                input.HeapPartial = found.Partial;
            }
        }
        catch (ProtocolException)
        {
            // Not enough memory or a damaged snapshot: the memory rules then report "not evaluated" instead of failing the whole answer.
        }
    }
}

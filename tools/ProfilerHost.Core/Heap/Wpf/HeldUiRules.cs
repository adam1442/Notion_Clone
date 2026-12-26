namespace ProfilerHost.Core.Heap.Wpf;

/// <summary>Publisher that lives long → delegate → window / view model / many of your objects.</summary>
public sealed class EventHandlerLeakRule : IHeapRule
{
    private const int ManyInstances = 10;

    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        foreach (var (type, instances) in c.Instances)
        {
            var ui = TypeKinds.IsUi(c.Name(type), c.Bases(type));
            if (!ui && (!c.IsUser(type) || instances.Count < ManyInstances)) continue;
            foreach (var (hold, path, count) in c.Holds(type))
            {
                if (hold != Hold.EventHandler || !ui && count < ManyInstances) continue;
                var window = TypeKinds.IsWindow(c.Name(type), c.Bases(type));
                var (closed, known) = window ? c.Closed(type) : (0, 0);
                // A single window that is still open may legitimately listen to an application-wide event.
                if (window && count == 1 && known > 0 && closed == 0) continue;
                var view = TypeKinds.IsView(c.Name(type), c.Bases(type));
                var confidence = closed > 0 || view && count >= 2 ? "high" : view || count >= ManyInstances ? "medium" : "low";
                var name = TypeKinds.Short(c.Name(type));
                yield return RuleText.EventHandler(name, c.Name(type), count, closed, confidence, view ? "high" : "warning",
                    c.Evidence(type, count, path, closed > 0 ? $"{closed} of them are closed windows" : null));
            }
        }
    }
}

/// <summary>A timer that was started and never stopped keeps its owner alive.</summary>
public sealed class TimerLeakRule : IHeapRule
{
    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        foreach (var (type, instances) in c.Instances)
        {
            var ui = TypeKinds.IsUi(c.Name(type), c.Bases(type));
            if (!ui && (!c.IsUser(type) || instances.Count < 10)) continue;
            if (c.Name(type).Contains("+<>c", StringComparison.Ordinal)) continue;
            foreach (var (hold, path, count) in c.Holds(type))
            {
                if (hold != Hold.Timer) continue;
                var (closed, known) = TypeKinds.IsWindow(c.Name(type), c.Bases(type)) ? c.Closed(type) : (0, 0);
                if (known > 0 && closed == 0 && count == 1) continue; // an open window with its own running timer
                var confidence = closed > 0 || count >= 2 ? "medium" : "low";
                yield return RuleText.Timer(TypeKinds.Short(c.Name(type)), c.Name(type), count, confidence, c.Evidence(type, count, path));
            }
        }
    }
}

/// <summary>A static field (directly or through a collection) that keeps a window, view model or DbContext.</summary>
public sealed class StaticReferenceRule : IHeapRule
{
    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        foreach (var (type, _) in c.Instances)
        {
            var name = c.Name(type);
            var bases = c.Bases(type);
            var view = TypeKinds.IsView(name, bases);
            var database = TypeKinds.IsDbContext(name, bases);
            if (!view && !database && !TypeKinds.IsViewModel(name, bases)) continue;
            foreach (var (hold, path, count) in c.Holds(type))
            {
                if (hold != Hold.StaticReference) continue;
                // One view model in a static field is a common, intentional singleton.
                var confidence = view || database || count >= 2 ? "medium" : "low";
                yield return RuleText.StaticReference(TypeKinds.Short(name), name, count, database, confidence,
                    view || database ? "warning" : "info", c.Evidence(type, count, path));
            }
        }
    }
}

/// <summary>Closed windows still in memory, or more windows/controls than in the baseline snapshot.</summary>
public sealed class WindowsNotReleasedRule : IHeapRule
{
    public IEnumerable<HeapFinding> Find(RuleContext c)
    {
        var before = c.Baseline?.TypeTotals(false);
        foreach (var (type, instances) in c.Instances)
        {
            var name = c.Name(type);
            if (!TypeKinds.IsView(name, c.Bases(type))) continue;
            var (closed, _) = TypeKinds.IsWindow(name, c.Bases(type)) ? c.Closed(type) : (0, 0);
            var grew = before is null ? 0 : instances.Count - (int)before.GetValueOrDefault((name, c.View.ModuleOfType(type))).Count;
            var holds = c.Holds(type).OrderByDescending(h => h.Count).ToList();
            var fromStatic = holds.Count > 0 && c.View.RootKindOf(holds[0].Path[0]) == KRootKind.Static;
            // WPF itself may keep the last closed window for a while; one alone is only reported with a static cause.
            var closedLeak = closed >= 2 || closed == 1 && fromStatic;
            if (!closedLeak && grew < 2) continue;
            var count = closedLeak ? closed : grew;
            var path = holds.Count > 0 ? holds[0].Path : null;
            yield return RuleText.WindowsNotReleased(TypeKinds.Short(name), name, count, closedLeak, closedLeak && closed >= 2 ? "high" : "medium",
                c.Evidence(type, instances.Count, path, closedLeak ? $"{closed} closed instances" : $"{grew} more than in the earlier snapshot"));
        }
    }
}

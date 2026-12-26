using System.Globalization;
using System.Text.RegularExpressions;

namespace ProfilerHost.Core.Heap.Paths;

/// <summary>What the sentence builder needs to know about one hop (collapsed hops carry `Repeat` &gt; 1).</summary>
public sealed record HopFacts(string Type, IReadOnlyList<string> Bases, string? Field, long? Items = null, string? ItemType = null, int Repeat = 1);

/// <summary>Turns a root path into sentences a beginner can read. Pure; container plumbing is left out.</summary>
public static partial class FriendlySteps
{
    [GeneratedRegex(@"^(.*)\+<([^>]+)>d(__\d+)?")]
    private static partial Regex StateMachine();

    public static List<string> Build(KRootKind kind, string root, IReadOnlyList<HopFacts> hops)
    {
        var steps = new List<string>();
        if (hops.Count == 0) return steps;
        steps.Add(RootSentence(kind, root, hops[0]));
        var i = Describe(hops, 0, steps, isRoot: true);
        while (i < hops.Count) i = Describe(hops, i, steps, isRoot: false);
        return steps;
    }

    private static string RootSentence(KRootKind kind, string root, HopFacts first) => kind switch
    {
        KRootKind.Static when root == "static storage" => "Held by static storage of the runtime",
        KRootKind.Static => $"Held by the static {(TypeKinds.IsDelegate(first.Type, first.Bases) ? "event" : "field")} `{TypeMember(root)}`",
        KRootKind.ThreadStatic => $"Held by the thread-static field `{TypeMember(root)}` (one per thread)",
        KRootKind.Stack => root.StartsWith("local in ", StringComparison.Ordinal)
            ? $"Held by a local variable in `{TypeMember(root[9..])}` (may be conservative)"
            : "Held by a local variable of a running method (may be conservative)",
        KRootKind.PinnedHandle => "Held by a pinned GC handle",
        KRootKind.StrongHandle => "Held by a strong GC handle",
        KRootKind.Finalizer => "Waiting for its finalizer to run",
        _ => "Held by the runtime",
    };

    /// <summary>"MyApp.EventBus.Changed" → "EventBus.Changed".</summary>
    private static string TypeMember(string full)
    {
        var dot = full.LastIndexOf('.');
        return dot <= 0 ? full : TypeKinds.Short(full[..dot]) + "." + full[(dot + 1)..];
    }

    private static string Name(HopFacts hop) => "`" + TypeKinds.Short(hop.Type) + "`";

    private static bool IsDelegatePlumbing(HopFacts hop) => TypeKinds.IsDelegate(hop.Type, hop.Bases) || hop.Field is "_invocationList" or "_helperObject"; // .NET 11 name

    private static bool IsArray(HopFacts hop) => hop.Type.EndsWith(']');

    /// <summary>Appends what hop `i` adds and returns the next hop to describe.</summary>
    private static int Describe(IReadOnlyList<HopFacts> hops, int i, List<string> steps, bool isRoot)
    {
        var hop = hops[i];

        if (TypeKinds.IsDelegate(hop.Type, hop.Bases))
        {
            if (!isRoot) steps.Add(hop.Field is { } f ? $"which has the event or callback `{Member(f)}`" : "which holds a callback");
            // Skip the multicast internals until `_target`.
            var j = i + 1;
            while (j < hops.Count && hops[j].Field != "_target" && (IsDelegatePlumbing(hops[j]) || IsArray(hops[j]))) j++;
            if (j >= hops.Count) return j;
            var target = hops[j];
            if (target.Type.Contains("+<>c", StringComparison.Ordinal))
                steps.Add($"which runs a lambda defined in `{TypeKinds.Short(target.Type[..target.Type.IndexOf("+<>c", StringComparison.Ordinal)])}`");
            else
                steps.Add($"which calls a method on {Name(target)}");
            // The target itself may be a collection, timer, ... that leads further.
            return Container(hops, j, steps, mentioned: true);
        }

        if (TypeKinds.IsTimer(hop.Type, hop.Bases))
        {
            var plumbing = hop.Type is "System.Threading.TimerQueueTimer" or "System.Threading.TimerHolder" or "System.Threading.Timer";
            if (plumbing && steps.Any(s => s.Contains("`System.Threading.Timer`", StringComparison.Ordinal))) return i + 1;
            steps.Add(plumbing
                ? "which runs a `System.Threading.Timer` that was not disposed"
                : $"which keeps the timer {Name(hop)} that was not stopped");
            return i + 1;
        }

        if (StateMachine().Match(hop.Type) is { Success: true } async)
        {
            steps.Add($"which is waiting inside the async method `{TypeKinds.Short(async.Groups[1].Value)}.{async.Groups[2].Value}`");
            return i + 1;
        }

        if (hop.Type.Contains("+<>c__DisplayClass", StringComparison.Ordinal))
        {
            steps.Add($"which is the set of variables captured by a lambda in `{TypeKinds.Short(hop.Type[..hop.Type.IndexOf("+<>c", StringComparison.Ordinal)])}`");
            return i + 1;
        }

        if (TypeKinds.Collection(hop.Type, hop.Bases) is not null) return Container(hops, i, steps, mentioned: false);

        if (!isRoot)
        {
            var through = hop.Field is { } field ? $" (field `{Member(field)}`)" : "";
            var repeat = hop.Repeat > 1 ? $", repeated {hop.Repeat.ToString("N0", CultureInfo.InvariantCulture).Replace(',', ' ')} times in a chain" : "";
            steps.Add($"which references {(IsArray(hop) ? "the array " : "")}{Name(hop)}{through}{repeat}");
        }
        return i + 1;
    }

    /// <summary>Collection: one sentence, then hide the internal arrays and entries up to the next real object.</summary>
    private static int Container(IReadOnlyList<HopFacts> hops, int i, List<string> steps, bool mentioned)
    {
        var hop = hops[i];
        if (TypeKinds.Collection(hop.Type, hop.Bases) is not { } what) return i + 1;
        var count = hop.Items is { } n ? n.ToString("N0", CultureInfo.InvariantCulture).Replace(',', ' ') + " " : "";
        var items = hop.ItemType is { } t ? $"`{TypeKinds.Short(t)}`" : "objects";
        steps.Add($"which keeps a {what} of {count}{items}{(hop.Items is > 1 or null && hop.ItemType is not null ? " objects" : "")}");
        var j = i + 1;
        while (j < hops.Count && IsInternal(hops[j])) j++;
        // The element itself is already covered by the sentence when it is of the item type.
        if (j < hops.Count && hop.ItemType is not null && hops[j].Type == hop.ItemType) j++;
        return j;
    }

    private static bool IsInternal(HopFacts hop) =>
        hop.Field is "items" or "_items" or "_entries" or "_buckets" or "_array" or "_tables" or "_buckets[]"
        || hop.Type.EndsWith("[]", StringComparison.Ordinal) && (hop.Type.Contains("Entry", StringComparison.Ordinal) || hop.Type.Contains("Node", StringComparison.Ordinal) || hop.Field is null)
        || hop.Type.Contains("+Node", StringComparison.Ordinal) || hop.Type.Contains("+VolatileNode", StringComparison.Ordinal) || hop.Type.Contains("+Tables", StringComparison.Ordinal);

    /// <summary>"&lt;Name&gt;k__BackingField" → "Name"; closure "&lt;&gt;4__this" → "this".</summary>
    public static string Member(string field)
    {
        if (field == "<>4__this") return "this";
        var end = field.IndexOf('>');
        return field.StartsWith('<') && end > 1 ? field[1..end] : field;
    }
}

using System.Text.RegularExpressions;

namespace ProfilerHost.Core.Analysis.Cpu;

/// <summary>Turns runtime method names into names a beginner recognises. The raw name is kept beside it.</summary>
public static partial class MethodNames
{
    [GeneratedRegex(@"^<(.*)>g__([^|]+)\|")]
    private static partial Regex LocalFunction();

    [GeneratedRegex(@"^<(.*)>b__")]
    private static partial Regex Lambda();

    [GeneratedRegex(@"^<(.*)>d(__\d+)?(`\d+)?$")]
    private static partial Regex StateMachine();

    [GeneratedRegex(@"\[(?>[^\[\]]+|\[(?<open>)|\](?<-open>))*(?(open)(?!))\]")]
    private static partial Regex TypeArguments();

    /// <summary>"Ns.Type`1[System.__Canon].Method(args)" → ("Ns.Type`1[…]", "Method").</summary>
    public static (string Type, string Method) Split(string raw)
    {
        var end = raw.Length;
        var depth = 0;
        var dot = -1;
        for (var i = 0; i < end; i++)
        {
            var c = raw[i];
            if (c is '[' or '<') depth++;
            else if (c is ']' or '>') depth--;
            else if (c == '(' && depth == 0) end = i;
            else if (c == '.' && depth == 0) dot = i;
        }
        if (dot <= 0) return ("", raw[..end]);
        if (raw[dot - 1] == '.') dot--; // ".ctor" / ".cctor"
        return (raw[..dot], raw[(dot + 1)..end]);
    }

    /// <summary>"Type.Method" without the argument list: the key used by the classifier tables.</summary>
    public static string Key(string raw)
    {
        var (type, method) = Split(raw);
        return type.Length == 0 ? method : type + "." + method;
    }

    /// <param name="isAsync">For state machines: the stack shows an async method builder.</param>
    public static (string Name, string TypeName, string Namespace) Friendly(string raw, bool isAsync)
    {
        var (type, method) = Split(raw);
        type = TypeArguments().Replace(type, ""); // "List`1[System.__Canon]": the dots inside are not namespaces
        var plus = type.IndexOf('+');
        var head = plus < 0 ? type : type[..plus];
        var nsEnd = head.LastIndexOf('.');
        var ns = nsEnd < 0 ? "" : head[..nsEnd];
        var types = type.Length == 0 ? [] : type[(nsEnd < 0 ? 0 : nsEnd + 1)..].Split('+').ToList();

        var suffix = "";
        if (types.Count > 1 && method == "MoveNext" && StateMachine().Match(types[^1]) is { Success: true } sm)
        {
            method = sm.Groups[1].Value;
            suffix = isAsync ? " (async)" : " (iterator)";
            types.RemoveAt(types.Count - 1);
        }
        types.RemoveAll(t => t.StartsWith("<>c", StringComparison.Ordinal));

        if (LocalFunction().Match(method) is { Success: true } local)
            method = $"{Plain(local.Groups[1].Value)} › {local.Groups[2].Value} (local function)";
        else if (Lambda().Match(method) is { Success: true } lambda)
            method = $"{Plain(lambda.Groups[1].Value)} (lambda)";
        else method = Plain(Generic(method));

        var typeName = string.Join('.', types.Select(Generic));
        return (typeName.Length == 0 ? method + suffix : $"{typeName}.{method}{suffix}", typeName, ns);
    }

    // "<Main>$" is the method the compiler makes from top-level statements.
    private static string Plain(string name) =>
        name == "<Main>$" ? "Main" : LocalFunction().Match(name) is { Success: true } l ? l.Groups[2].Value : name;

    /// <summary>"List`1[System.__Canon]" → "List&lt;T&gt;".</summary>
    private static string Generic(string name)
    {
        var tick = name.IndexOf('`');
        var bracket = name.IndexOf('[');
        if (tick < 0) return bracket < 0 ? name : name[..bracket] + "<…>";
        var digits = new string(name.Skip(tick + 1).TakeWhile(char.IsAsciiDigit).ToArray());
        var n = int.TryParse(digits, out var parsed) ? parsed : 1;
        return name[..tick] + (n == 1 ? "<T>" : "<" + string.Join(',', Enumerable.Range(1, Math.Min(n, 8)).Select(i => "T" + i)) + ">");
    }

    private static readonly string[] FrameworkPrefixes =
    [
        "System.", "Microsoft.", "Windows.", "MS.", "PresentationCore", "PresentationFramework", "PresentationUI",
        "UIAutomation", "DirectWriteForwarder",
    ];

    public static bool IsFrameworkModule(string module) =>
        module is "System" or "mscorlib" or "netstandard" or "WindowsBase" or "ReachFramework" or "WindowsFormsIntegration"
        || FrameworkPrefixes.Any(p => module.StartsWith(p, StringComparison.OrdinalIgnoreCase));
}

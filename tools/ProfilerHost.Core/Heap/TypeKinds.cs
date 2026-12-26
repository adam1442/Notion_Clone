using System.Text;

namespace ProfilerHost.Core.Heap;

/// <summary>Pure classification of types by name and base names (the only type facts a snapshot has).</summary>
public static class TypeKinds
{
    private static bool Derives(string type, IReadOnlyList<string> bases, params string[] names) =>
        names.Contains(type) || bases.Any(names.Contains);

    public static bool IsDelegate(string type, IReadOnlyList<string> bases) =>
        Derives(type, bases, "System.Delegate", "System.MulticastDelegate") || type is "System.EventHandler"
        || type.StartsWith("System.EventHandler<", StringComparison.Ordinal) || type.StartsWith("System.Action", StringComparison.Ordinal)
        || type.StartsWith("System.Func<", StringComparison.Ordinal) || type.EndsWith("EventHandler", StringComparison.Ordinal);

    public static bool IsWindow(string type, IReadOnlyList<string> bases) => Derives(type, bases, "System.Windows.Window");
    public static bool IsView(string type, IReadOnlyList<string> bases) =>
        Derives(type, bases, "System.Windows.Window", "System.Windows.Controls.UserControl", "System.Windows.Controls.Page");
    public static bool IsViewModel(string type, IReadOnlyList<string> bases) =>
        Outer(type).EndsWith("ViewModel", StringComparison.Ordinal) || bases.Any(b => Outer(b).EndsWith("ViewModelBase", StringComparison.Ordinal));
    public static bool IsDbContext(string type, IReadOnlyList<string> bases) => Derives(type, bases, "Microsoft.EntityFrameworkCore.DbContext", "System.Data.Entity.DbContext");
    public static bool IsUi(string type, IReadOnlyList<string> bases) => IsView(type, bases) || IsViewModel(type, bases);

    public static bool IsTimer(string type, IReadOnlyList<string> bases) =>
        Derives(type, bases, "System.Windows.Threading.DispatcherTimer", "System.Timers.Timer", "System.Threading.Timer", "System.Threading.TimerQueueTimer");

    /// <summary>"list", "dictionary" or "set" for the common collection classes, else null.</summary>
    public static string? Collection(string type, IReadOnlyList<string> bases)
    {
        foreach (var name in bases.Prepend(type))
        {
            var outer = Outer(name);
            if (outer is "System.Collections.Generic.List" or "System.Collections.ObjectModel.Collection" or "System.Collections.ObjectModel.ObservableCollection"
                or "System.Collections.Generic.Queue" or "System.Collections.Generic.Stack" or "System.Collections.ArrayList" or "System.Collections.Generic.LinkedList"
                or "System.Collections.Concurrent.ConcurrentQueue" or "System.Collections.Concurrent.ConcurrentBag") return "list";
            if (outer is "System.Collections.Generic.Dictionary" or "System.Collections.Concurrent.ConcurrentDictionary" or "System.Collections.Hashtable"
                or "System.Collections.Generic.SortedDictionary") return "dictionary";
            if (outer is "System.Collections.Generic.HashSet" or "System.Collections.Generic.SortedSet") return "set";
        }
        return null;
    }

    private static string Outer(string name)
    {
        var at = name.IndexOf('<');
        // "Ns.Foo+<>c" starts a compiler-generated name, not generic arguments.
        return at > 0 && name[at - 1] is not ('+' or '.') && !name.EndsWith("[]", StringComparison.Ordinal) ? name[..at] : name;
    }

    /// <summary>"System.Collections.Generic.List&lt;MyApp.Item&gt;" → "List&lt;Item&gt;"; "MyApp.Outer+Inner" → "Outer.Inner".</summary>
    public static string Short(string name)
    {
        var result = new StringBuilder();
        var start = 0;
        for (var i = 0; i <= name.Length; i++)
        {
            if (i < name.Length && name[i] is not ('<' or '>' or ',' or ' ' or '[' or ']')) continue;
            var part = name[start..i];
            var dot = part.LastIndexOf('.');
            result.Append((dot >= 0 ? part[(dot + 1)..] : part).Replace('+', '.'));
            if (i < name.Length) result.Append(name[i]);
            start = i + 1;
        }
        return result.ToString();
    }
}

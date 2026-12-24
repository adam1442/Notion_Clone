// WPF-free (linked into tools/XamlPreviewHost.Tests): which project types can be expanded from source, which files may be read,
// and the limits that keep the expansion finite.
using System.Security.Cryptography;
using System.Text;

namespace XamlPreviewHost.Rendering;

/// <summary>One entry of the editor's <c>sourceTypes</c> map (see docs/XAML_PREVIEW_PROTOCOL.md §4a).</summary>
public sealed class SourceTypeInfo
{
    /// <summary>CLR full name (<c>App.Views.AreaHeader</c>).</summary>
    public string Type { get; set; } = "";
    public string? Assembly { get; set; }
    /// <summary>userControl (File = its .xaml) | control (File = the declaring .cs, Theme = Themes/Generic.xaml).</summary>
    public string Kind { get; set; } = "userControl";
    /// <summary>control: simple name of the first framework base class (Control, Button, …).</summary>
    public string? Base { get; set; }
    public string File { get; set; } = "";
    public string? Theme { get; set; }
    /// <summary>Directory of the declaring project.</summary>
    public string? Root { get; set; }

    public bool IsControl => Kind == "control";
    public string Id => Type + "," + (Assembly ?? "");
    public string SimpleName => Type.Substring(Type.LastIndexOf('.') + 1);
}

/// <summary>Unsaved editor buffer of a file.</summary>
public sealed class SourceBuffer
{
    public string Path { get; set; } = "";
    public string Text { get; set; } = "";
}

/// <summary>A project type that is still shown as a placeholder, and why.</summary>
/// <param name="Reason">unresolved | undeclaredPrefix | cycle | depth | size | unreadable | noStyle</param>
public sealed record PlaceholderInfo(string Name, string Reason);

internal static class ExpansionLimits
{
    public const int MaxDepth = 8;
    public const int MaxTypes = 2000;
    public const int MaxFileChars = 512 * 1024;
    public const int MaxInstances = 200;
    public const long MaxTotalChars = 4 * 1024 * 1024;
    public const char ChainSeparator = '|';

    /// <summary>Whether <paramref name="id"/> may be expanded below its ancestors: null = yes, otherwise the reason.</summary>
    public static string? Check(IReadOnlyList<string> chain, string id)
    {
        if (chain.Contains(id)) return "cycle";
        return chain.Count >= MaxDepth ? "depth" : null;
    }
}

/// <summary>Instance / character budget of one render (templates can repeat a control many times).</summary>
internal sealed class ExpansionBudget
{
    private int instances;
    private long chars;

    public bool TryTake(int length)
    {
        if (instances >= ExpansionLimits.MaxInstances || chars + length > ExpansionLimits.MaxTotalChars) return false;
        instances++;
        chars += length;
        return true;
    }

    public void Reset()
    {
        instances = 0;
        chars = 0;
    }
}

internal sealed class SourceCatalog
{
    private readonly Dictionary<string, List<SourceTypeInfo>> byName = new(StringComparer.Ordinal);
    private readonly Dictionary<string, SourceTypeInfo> byId = new(StringComparer.Ordinal);
    private readonly Dictionary<string, string> buffers = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<string> roots = new();

    public SourceCatalog(IEnumerable<SourceTypeInfo>? types, IEnumerable<SourceBuffer>? unsaved, IEnumerable<string?> projectDirs)
    {
        foreach (var d in projectDirs)
        {
            var full = Full(d);
            if (full != null) roots.Add(full.TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar);
        }
        foreach (var t in (types ?? Enumerable.Empty<SourceTypeInfo>()).Take(ExpansionLimits.MaxTypes))
        {
            if (t == null || string.IsNullOrWhiteSpace(t.Type) || string.IsNullOrWhiteSpace(t.File) || !byId.TryAdd(t.Id, t)) continue;
            if (!byName.TryGetValue(t.Type, out var list)) byName[t.Type] = list = new();
            list.Add(t);
        }
        foreach (var b in unsaved ?? Enumerable.Empty<SourceBuffer>())
        {
            var full = b == null ? null : Full(b.Path);
            if (full != null) buffers[full] = b!.Text ?? "";
        }
        Signature = byId.Count == 0 ? "" : Hash(string.Join("\n", byId.Values.Select(t => t.Id + t.Kind + t.Base + t.File + t.Theme).OrderBy(s => s, StringComparer.Ordinal))
            + string.Join("\n", buffers.Select(b => b.Key + b.Value).OrderBy(s => s, StringComparer.Ordinal)));
    }

    public bool IsEmpty => byId.Count == 0;

    /// <summary>Changes when the map or a buffer changes (cache key of dictionaries parsed with these sources).</summary>
    public string Signature { get; }

    public SourceTypeInfo? ById(string id) => byId.TryGetValue(id, out var t) ? t : null;

    /// <summary>Element <paramref name="local"/> of a <c>clr-namespace:</c> xmlns. Without <c>assembly=</c> the project of the referring file wins.</summary>
    public SourceTypeInfo? Find(string? uri, string local, string? contextRoot)
    {
        if (uri == null || !uri.StartsWith("clr-namespace:", StringComparison.Ordinal)) return null;
        string rest = uri.Substring("clr-namespace:".Length);
        int semi = rest.IndexOf(';');
        string ns = (semi < 0 ? rest : rest.Substring(0, semi)).Trim();
        string? asm = null;
        if (semi >= 0)
        {
            string tail = rest.Substring(semi + 1).Trim();
            if (tail.StartsWith("assembly=", StringComparison.Ordinal)) asm = tail.Substring("assembly=".Length).Trim().TrimEnd(';');
        }
        if (!byName.TryGetValue(ns.Length == 0 ? local : ns + "." + local, out var list)) return null;
        if (!string.IsNullOrEmpty(asm)) return list.FirstOrDefault(t => string.Equals(t.Assembly, asm, StringComparison.OrdinalIgnoreCase));
        var context = Full(contextRoot);
        return list.FirstOrDefault(t => context != null && string.Equals(Full(t.Root), context, StringComparison.OrdinalIgnoreCase)) ?? list[0];
    }

    /// <summary>True when the path (links followed) lies inside one of the project directories.</summary>
    public bool IsInside(string? path)
    {
        var full = Full(path);
        if (full == null || !Under(full)) return false;
        try
        {
            var target = new FileInfo(full).ResolveLinkTarget(true);
            return target == null || Under(target.FullName);
        }
        catch (IOException) { return true; } // missing file: reading reports it
    }

    private bool Under(string full) => roots.Any(r => full.StartsWith(r, StringComparison.OrdinalIgnoreCase));

    /// <summary>Text of a project file (unsaved buffer first). <paramref name="error"/> says why it was refused.</summary>
    public string? Read(string? path, out string? error)
    {
        error = null;
        var full = Full(path);
        if (full == null || !IsInside(full))
        {
            error = "it is outside the project directories";
            return null;
        }
        try
        {
            if (!buffers.TryGetValue(full, out var text))
            {
                var info = new FileInfo(full);
                if (!info.Exists) { error = "the file does not exist"; return null; }
                if (info.Length > ExpansionLimits.MaxFileChars * 4L) { error = "the file is too large"; return null; }
                text = File.ReadAllText(full);
            }
            if (text.Length > ExpansionLimits.MaxFileChars) { error = "the file is too large"; return null; }
            return text.TrimStart('\uFEFF');
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            error = e.Message;
            return null;
        }
    }

    internal static string? Full(string? path)
    {
        if (string.IsNullOrWhiteSpace(path)) return null;
        try { return Path.GetFullPath(path); }
        catch { return null; }
    }

    private static string Hash(string s) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(s)), 0, 8);
}

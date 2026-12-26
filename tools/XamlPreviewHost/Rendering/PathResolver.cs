namespace XamlPreviewHost.Rendering;

internal enum ResolveKind
{
    Found,
    NotFound,
    /// <summary>http(s)/ftp: never fetched (network access is disabled).</summary>
    Network,
    /// <summary>pack://application:,,,/Other.Assembly;component/... that is not a file in the project.</summary>
    ExternalAssembly,
}

internal readonly record struct ResolveResult(ResolveKind Kind, string? Path, string? Assembly);

/// <summary>
/// Assemblies of the .NET desktop framework itself. Their pack URIs are safe without loading any project code, so they
/// work when project assemblies are off. Exact simple names only: never a prefix match.
/// </summary>
internal static class FrameworkAssemblies
{
    private static readonly HashSet<string> Names = new(StringComparer.OrdinalIgnoreCase)
    {
        "PresentationFramework", "PresentationCore", "WindowsBase", "System.Windows.Controls.Ribbon",
        "PresentationFramework.Fluent", "PresentationFramework.Aero", "PresentationFramework.Aero2", "PresentationFramework.AeroLite",
        "PresentationFramework.Classic", "PresentationFramework.Luna", "PresentationFramework.Royale",
    };

    /// <summary>Accepts the assembly segment of a pack URI: <c>Name[;v1.0.0.0[;publickeytoken]]</c>.</summary>
    public static bool Contains(string? packAssembly) => packAssembly != null && Names.Contains(packAssembly.Split(';')[0]);
}

/// <summary>Maps XAML resource references (relative, /rooted, pack://application:,,,/..., file:///) to files on disk.</summary>
internal sealed class PathResolver
{
    private const string PackApp = "pack://application:,,,";
    private const string PackSite = "pack://siteoforigin:,,,";
    private static readonly string[] ResourceExtensions =
    {
        ".xaml", ".png", ".jpg", ".jpeg", ".bmp", ".gif", ".ico", ".tif", ".tiff", ".wdp", ".jxr", ".cur",
    };

    private readonly Func<string, bool, bool> probe;
    /// <summary>Shares the previewed document / project live on: the only UNC locations that may be touched.</summary>
    private readonly HashSet<string> ownShares = new();

    /// <param name="probe">File/directory existence check (tests observe which paths are touched).</param>
    public PathResolver(string? xamlDir, string? projectDir, Func<string, bool, bool>? probe = null)
    {
        this.probe = probe ?? ((path, directory) => directory ? Directory.Exists(path) : File.Exists(path));
        foreach (var d in new[] { xamlDir, projectDir })
            if (UncPath.ShareOf(d) is { } share) ownShares.Add(share);
        XamlDir = Normalize(xamlDir);
        ProjectDir = Normalize(projectDir);
    }

    public string? XamlDir { get; }
    public string? ProjectDir { get; }

    private static string? Normalize(string? dir)
    {
        if (string.IsNullOrWhiteSpace(dir)) return null;
        try { return Path.GetFullPath(dir); }
        catch { return null; }
    }

    public static bool LooksLikeResource(string value)
    {
        string v = value.Trim();
        if (v.Length == 0 || v[0] == '{') return false;
        if (v.StartsWith("pack://", StringComparison.OrdinalIgnoreCase)) return true;
        int q = v.IndexOfAny(new[] { '?', '#' });
        if (q >= 0) v = v.Substring(0, q);
        foreach (var ext in ResourceExtensions)
            if (v.EndsWith(ext, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    /// <summary>Set when a picture on disk was referenced; the renderer resets it per render (see Util/GcPolicy.cs).</summary>
    public static bool ImageFileUsed;

    public static string ToFileUri(string path)
    {
        if (Path.GetExtension(path).ToLowerInvariant() is ".png" or ".jpg" or ".jpeg" or ".bmp" or ".gif" or ".ico" or ".tif" or ".tiff" or ".wdp" or ".jxr")
            ImageFileUsed = true;
        return new Uri(path).AbsoluteUri;
    }

    /// <summary>True when using <paramref name="value"/> (a path, file URI or markup extension) would reach another machine.</summary>
    public bool IsBlocked(string value) => UncPath.FindIn(value).Any(u => UncPath.ShareOf(u) is not { } share || !ownShares.Contains(share));

    public ResolveResult Resolve(string value, bool directory = false)
    {
        string v = value.Trim();
        if (v.Length == 0) return new ResolveResult(ResolveKind.NotFound, null, null);
        if (IsBlocked(v)) return new ResolveResult(ResolveKind.Network, null, null); // before ANY file access

        string? asm = null;
        bool projectRelative = false;
        bool siteRelative = false;
        string rest = v;

        if (v.StartsWith(PackApp, StringComparison.OrdinalIgnoreCase))
        {
            rest = v.Substring(PackApp.Length);
            projectRelative = true;
        }
        else if (v.StartsWith(PackSite, StringComparison.OrdinalIgnoreCase))
        {
            rest = v.Substring(PackSite.Length);
            siteRelative = true;
        }
        else if (v.StartsWith("pack://", StringComparison.OrdinalIgnoreCase))
        {
            return new ResolveResult(ResolveKind.NotFound, null, null);
        }
        else if (v.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                 || v.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                 || v.StartsWith("ftp://", StringComparison.OrdinalIgnoreCase))
        {
            return new ResolveResult(ResolveKind.Network, null, null);
        }
        else if (v.StartsWith("file:", StringComparison.OrdinalIgnoreCase))
        {
            if (Uri.TryCreate(v, UriKind.Absolute, out var fu) && Exists(fu.LocalPath, directory))
                return new ResolveResult(ResolveKind.Found, fu.LocalPath, null);
            return new ResolveResult(ResolveKind.NotFound, null, null);
        }
        else if ((v.StartsWith("/") || v.StartsWith("\\")) && !v.StartsWith("//") && !v.StartsWith("\\\\"))
        {
            projectRelative = true;
        }
        else if (Path.IsPathRooted(v))
        {
            string full = SafeFull(v);
            return Exists(full, directory)
                ? new ResolveResult(ResolveKind.Found, full, null)
                : new ResolveResult(ResolveKind.NotFound, null, null);
        }

        // strip query/fragment (but not the '#' of font family names - those are handled by the caller)
        if (!directory)
        {
            int q = rest.IndexOf('?');
            if (q >= 0) rest = rest.Substring(0, q);
        }

        rest = rest.TrimStart('/', '\\');
        int ci = rest.IndexOf(";component/", StringComparison.OrdinalIgnoreCase);
        if (ci >= 0)
        {
            asm = rest.Substring(0, ci);
            rest = rest.Substring(ci + ";component/".Length).TrimStart('/', '\\'); // never rooted: it would replace the base folder
            projectRelative = true;
            // a project file with the same relative path must never stand in for a framework resource
            if (FrameworkAssemblies.Contains(asm)) return new ResolveResult(ResolveKind.ExternalAssembly, null, asm);
        }
        rest = rest.Replace('/', Path.DirectorySeparatorChar).Replace('\\', Path.DirectorySeparatorChar);

        var bases = new List<string?>();
        if (siteRelative) bases.Add(XamlDir);
        else if (projectRelative) { bases.Add(ProjectDir); bases.Add(XamlDir); }
        else { bases.Add(XamlDir); bases.Add(ProjectDir); }

        foreach (var b in bases)
        {
            if (b == null) continue;
            string candidate = SafeFull(Path.Combine(b, rest));
            if (Exists(candidate, directory)) return new ResolveResult(ResolveKind.Found, candidate, asm);
        }
        return asm != null
            ? new ResolveResult(ResolveKind.ExternalAssembly, null, asm)
            : new ResolveResult(ResolveKind.NotFound, null, null);
    }

    private static string SafeFull(string p)
    {
        try { return Path.GetFullPath(p); }
        catch { return p; }
    }

    private bool Exists(string path, bool directory)
    {
        if (IsBlocked(path)) return false; // e.g. a combined "…;component///server/share"
        try { return probe(path, directory); }
        catch { return false; }
    }
}

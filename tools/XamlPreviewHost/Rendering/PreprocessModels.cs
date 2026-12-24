namespace XamlPreviewHost.Rendering;

internal sealed class PreprocessOptions
{
    public bool AssignUids = true;
    public bool PromoteDesign = true;
    public bool TolerateUnknown = true;
    /// <summary>Keep pack://application:,,,/Other.Assembly;component/... references (assemblies are loaded and trusted).</summary>
    public bool AllowExternalPack;
    public bool AllowsPack(string? assembly) => AllowExternalPack || FrameworkAssemblies.Contains(assembly);
    /// <summary>Why project types are unavailable (completes warnings, see <see cref="AssemblyHints"/>).</summary>
    public string AssemblyReason = AssemblyHints.Reason(AssemblyStatus.NotRequested);
    /// <summary>Effective WPF major of the host; the Fluent dictionaries exist from 9 on.</summary>
    public int WpfMajor = int.MaxValue;
    /// <summary>Workspace not trusted: elements that can execute code or touch the network (ObjectDataProvider, ...) are removed.</summary>
    public bool Sandbox;
    /// <summary>Host WPF major &lt; 10: expand <c>Grid ColumnDefinitions="…"</c> shorthand into property elements.</summary>
    public bool GridShorthandPolyfill;
    /// <summary>Remove <c>ThemeMode</c> from the root element: the property does not exist on WPF &lt; 9 and the root Window is never shown, so the theme is merged as a Fluent dictionary instead.</summary>
    public bool StripThemeMode;
    /// <summary>Family name → folder when the font is installed per-user but invisible to WPF (host font catalog); null = not applicable.</summary>
    public Func<string, string?>? UserFontDirFor;
    /// <summary>Resource keys whose {StaticResource K} must become {DynamicResource K} (missing resources must not abort the render).</summary>
    public HashSet<string> ForceDynamic = new(StringComparer.Ordinal);

    /// <summary>Project types that are expanded from source when they cannot be resolved.</summary>
    public SourceCatalog? Sources;
    /// <summary>Ids of the source types this text is nested in (cycle / depth guard).</summary>
    public string[] Chain = Array.Empty<string>();
    /// <summary>Project directory of the file (xmlns without <c>assembly=</c>).</summary>
    public string? ContextRoot;
    public ICollection<PlaceholderInfo>? Placeholders;

    /// <summary>Options for a file of a source type: same trust and runtime rules, no uids, no design values.</summary>
    public PreprocessOptions ForSource(string[] chain, string? root) => new()
    {
        AssignUids = false, PromoteDesign = false, TolerateUnknown = true, AllowExternalPack = AllowExternalPack, AssemblyReason = AssemblyReason,
        WpfMajor = WpfMajor, GridShorthandPolyfill = GridShorthandPolyfill, UserFontDirFor = UserFontDirFor, StripThemeMode = true,
        Sources = Sources, Chain = chain, ContextRoot = root, Placeholders = Placeholders,
    };
}

/// <summary>uid -> range in the ORIGINAL text (offsets; converted to line/col by the renderer).</summary>
internal sealed class SourceEntry
{
    public string Uid = "";
    public int Start;
    public int End;
    public int TagEnd;
}

internal sealed class PreprocessResult
{
    public string Text = "";
    public EditMap Map = null!;
    public List<SourceEntry> Sources = new();
    public List<string> Warnings = new();
    public string? RootLocal;
    public string? RootUri;
    public double? DesignWidth;
    public double? DesignHeight;
    /// <summary>Absolute paths of &lt;ResourceDictionary Source="..."/&gt; children that were lifted out of the document.</summary>
    public List<string> DictionaryRefs = new();
    /// <summary>Keys of keyed resources that were removed (unresolvable types); references to them become dynamic.</summary>
    public HashSet<string> RemovedKeys = new(StringComparer.Ordinal);
    /// <summary>d:DataContext="{d:DesignInstance Type=local:Vm}" on the root: (xmlns uri, type name).</summary>
    public (string Uri, string Name)? DesignInstance;
}

internal sealed class NsScope
{
    private readonly Dictionary<string, string> map = new(StringComparer.Ordinal);
    private readonly NsScope? parent;

    public NsScope(NsScope? parent) => this.parent = parent;

    public void Set(string prefix, string uri) => map[prefix] = uri;

    public string? Lookup(string prefix)
    {
        for (var s = this; s != null; s = s.parent)
            if (s.map.TryGetValue(prefix, out var uri)) return uri;
        return prefix == "xml" ? "http://www.w3.org/XML/1998/namespace" : null;
    }
}

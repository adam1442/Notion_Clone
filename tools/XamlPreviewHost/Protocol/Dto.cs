using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace XamlPreviewHost.Protocol;

/// <summary>One request frame. Flat object, discriminated by <see cref="Type"/> (hello | render | hitTest | shutdown).</summary>
public sealed class Request
{
    public string? Type { get; set; }
    public long Id { get; set; }

    // render
    public string? XamlText { get; set; }
    public string? XamlPath { get; set; }
    public string? ProjectDir { get; set; }
    public string? AppXamlPath { get; set; }
    public List<string>? ResourceDictionaries { get; set; }
    public List<string>? AssemblyPaths { get; set; }
    /// <summary>Extra directories assemblies may be loaded from (in addition to projectDir).</summary>
    public List<string>? AssemblyDirs { get; set; }
    public bool LoadAssemblies { get; set; }
    /// <summary>The editor asserts the workspace is trusted. Required for loadAssemblies to have any effect.</summary>
    public bool Trusted { get; set; }
    /// <summary>Why loadAssemblies is false: off | untrusted | notBuilt. Only used to word warnings.</summary>
    public string? AssemblyState { get; set; }
    /// <summary>render: project types that are expanded from source when they cannot be loaded.</summary>
    public List<Rendering.SourceTypeInfo>? SourceTypes { get; set; }
    /// <summary>render: unsaved editor buffers of source files.</summary>
    public List<Rendering.SourceBuffer>? SourceBuffers { get; set; }
    /// <summary>render: directories source files may be read from (in addition to projectDir).</summary>
    public List<string>? ProjectDirs { get; set; }
    public double? Width { get; set; }
    public double? Height { get; set; }
    public double? Dpi { get; set; }
    /// <summary>transparent | white | dark | checker</summary>
    public string? Background { get; set; }
    public RenderOptions? Options { get; set; }

    // ---- protocol v2 (all optional; absent = v1 behaviour)
    /// <summary>hello: highest protocol the client speaks. The host answers min(client, 2); absent = 1.</summary>
    public int? Protocol { get; set; }
    /// <summary>render/hitTest/closeSession/cancel: independent document slot. Absent = the single implicit v1 session.</summary>
    public string? SessionId { get; set; }
    /// <summary>active | background. Active requests are served before queued background ones.</summary>
    public string? Priority { get; set; }
    /// <summary>render (W4, capability viewOverrides): ltr | rtl → FlowDirection of the host root. Anything else is ignored.</summary>
    public string? FlowDirection { get; set; }
    /// <summary>render (W4): BCP-47 language tag → XmlLanguage of the host root (bindings/StringFormat use its culture).</summary>
    public string? Language { get; set; }
    /// <summary>render (W4): light | dark → forces the Fluent theme (WPF 9+); overrides ThemeMode of the document.</summary>
    public string? Theme { get; set; }
    /// <summary>cancel: id of the request to cancel (queued or running). Without it, every request of <see cref="SessionId"/>.</summary>
    public long? TargetId { get; set; }
    /// <summary>listFonts: rescan instead of answering from the cache.</summary>
    public bool? Refresh { get; set; }
    /// <summary>selfDiagnostics: font family names to probe (in addition to Segoe UI and a deliberately missing family).</summary>
    public List<string>? Fonts { get; set; }

    // hitTest (document units = DIPs of the rendered root, see layoutWidth/scale in the render response)
    public double? X { get; set; }
    public double? Y { get; set; }
}

public sealed class RenderOptions
{
    /// <summary>Promote d:Text/d:Content/d:ItemsSource/d:Width/d:Height/d:DataContext to real attributes (default true).</summary>
    public bool? PromoteDesignAttributes { get; set; }
    /// <summary>Replace unresolvable custom elements by placeholders instead of failing (default true).</summary>
    public bool? TolerateUnknownTypes { get; set; }
    /// <summary>Assign Uid="kkN" to every UIElement start tag (default true).</summary>
    public bool? AssignUids { get; set; }
    /// <summary>PNGs bigger than this are written to tempDir and returned as pngPath (default 192).</summary>
    public int? PngInlineLimitKb { get; set; }
    public string? TempDir { get; set; }
    public int? RestartAfterRenders { get; set; }
    public int? RestartWorkingSetMb { get; set; }
    public int? TimeoutMs { get; set; }
    public int? MaxElements { get; set; }
    /// <summary>Instantiate d:DesignInstance types (only with trusted + loadAssemblies; default true).</summary>
    public bool? DesignDataContext { get; set; }
    /// <summary>Pump the dispatcher once after layout so lazily created visuals exist (default true).</summary>
    public bool? Flush { get; set; }
    /// <summary>auto (default: expand only when the WPF major is &lt; 10) | always | never — Grid ColumnDefinitions/RowDefinitions shorthand polyfill.</summary>
    public string? GridShorthand { get; set; }
    /// <summary>Pretend the host runs this WPF major (only values below the real one have an effect on polyfills). For self-tests.</summary>
    public int? EmulateWpfMajor { get; set; }
}

public sealed class ElementDto
{
    public string Uid { get; set; } = "";
    public string Type { get; set; } = "";
    public string? Name { get; set; }
    public double X { get; set; }
    public double Y { get; set; }
    public double W { get; set; }
    public double H { get; set; }
    public string? ParentUid { get; set; }
}

public sealed class SourceMapDto
{
    public string Uid { get; set; } = "";
    /// <summary>Full element range in the ORIGINAL text (1-based line/col; end is exclusive).</summary>
    public int StartLine { get; set; }
    public int StartCol { get; set; }
    public int EndLine { get; set; }
    public int EndCol { get; set; }
    /// <summary>End of the start tag only (exclusive).</summary>
    public int TagEndLine { get; set; }
    public int TagEndCol { get; set; }
}

public sealed class ErrorDto
{
    public ErrorDto() { }
    public ErrorDto(string kind, string message, int? line = null, int? col = null)
    {
        Kind = kind;
        Message = message;
        Line = line;
        Col = col;
    }

    public string Message { get; set; } = "";
    public int? Line { get; set; }
    public int? Col { get; set; }
    /// <summary>xml | parse | type | resource | font | io | host | assembly | unsupported | timeout | cancelled | oom | internal | argument</summary>
    public string Kind { get; set; } = "internal";
    /// <summary>CLR type of the innermost exception (e.g. System.IO.FileNotFoundException), when the error came from an exception.</summary>
    public string? ExceptionType { get; set; }
    /// <summary>Full exception chain "Type: message ← Type: message", never replaced by a generic text.</summary>
    public string? Detail { get; set; }
}

public sealed class FaceDto
{
    public int Weight { get; set; }
    public string Style { get; set; } = "Normal";
    public string Stretch { get; set; } = "Normal";
}

public sealed class FontFamilyDto
{
    public string Name { get; set; } = "";
    public List<string>? LocalizedNames { get; set; }
    public bool? IsSymbol { get; set; }
    public bool? IsMonospace { get; set; }
    /// <summary>system | user | project</summary>
    public string Source { get; set; } = "system";
    public List<FaceDto> Faces { get; set; } = new();
}

public sealed class DiagItemDto
{
    public string Section { get; set; } = "";
    public string Key { get; set; } = "";
    public string Value { get; set; } = "";
    /// <summary>ok | warn | fail | info</summary>
    public string Status { get; set; } = "info";
}

public sealed class FontProbeDto
{
    public string Font { get; set; } = "";
    public double Width { get; set; }
    public double BaselineWidth { get; set; }
    /// <summary>true = the measured width differs from the fallback width, i.e. WPF really applied a different face.</summary>
    public bool Applied { get; set; }
    public string? Resolved { get; set; }
    public string? Note { get; set; }
}

public sealed class Response
{
    /// <summary>Collected while rendering; serialized as <see cref="SourceFiles"/> / <see cref="Placeholders"/> (templates fill them during layout).</summary>
    [JsonIgnore] public HashSet<string>? SourceFileSet { get; set; }
    [JsonIgnore] public HashSet<Rendering.PlaceholderInfo>? PlaceholderSet { get; set; }
    /// <summary>render: project files read (or tried) for source expansion — the editor re-renders when one is saved.</summary>
    public List<string>? SourceFiles => SourceFileSet is { Count: > 0 } f ? f.ToList() : null;
    public List<Rendering.PlaceholderInfo>? Placeholders => PlaceholderSet is { Count: > 0 } p ? p.ToList() : null;

    public string? Type { get; set; }
    public long Id { get; set; }
    public bool Ok { get; set; }

    // hello
    public string? Version { get; set; }
    public string? Runtime { get; set; }
    public string? WpfVersion { get; set; }
    public int? Protocol { get; set; }
    public int? Pid { get; set; }
    /// <summary>hello (v2): 'sessions','listFonts','inspect','diagnostics','themeMode','gridShorthandPolyfill'.</summary>
    public List<string>? Capabilities { get; set; }
    public int? MinProtocol { get; set; }
    public int? WpfMajor { get; set; }
    public string? ProcessArch { get; set; }
    public long? WorkingSetMb { get; set; }

    /// <summary>Echo of the request's sessionId (v2).</summary>
    public string? SessionId { get; set; }
    public int? SessionCount { get; set; }

    // listFonts
    public List<FontFamilyDto>? Families { get; set; }
    /// <summary>Changes when the set of installed fonts changes (system + per-user + project). Cache key for the editor.</summary>
    public string? Signature { get; set; }
    public List<string>? Notes { get; set; }

    // selfDiagnostics
    public List<DiagItemDto>? Diagnostics { get; set; }
    public List<FontProbeDto>? Probes { get; set; }

    // render
    public string? PngBase64 { get; set; }
    public string? PngPath { get; set; }
    public int? PixelWidth { get; set; }
    public int? PixelHeight { get; set; }
    public double? Dpi { get; set; }
    /// <summary>pixels per DIP (dpi / 96). Element/hit-test coordinates are DIPs; multiply by scale for image pixels.</summary>
    public double? Scale { get; set; }
    public double? LayoutWidth { get; set; }
    public double? LayoutHeight { get; set; }
    public string? RootType { get; set; }
    public List<ElementDto>? Elements { get; set; }
    public bool? ElementsTruncated { get; set; }
    public List<SourceMapDto>? SourceMap { get; set; }
    public List<string>? Warnings { get; set; }
    public ErrorDto? Error { get; set; }
    public long? ElapsedMs { get; set; }

    // hitTest
    public string? Uid { get; set; }
    public List<string>? Chain { get; set; }

    // lifecycle hints
    /// <summary>true = the editor should restart the host (memory guard, timeout, stale assemblies).</summary>
    public bool? Restart { get; set; }
    public string? Hint { get; set; }
    public bool? Cancelled { get; set; }
}

public static class Json
{
    public static readonly JsonSerializerOptions Options = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
        NumberHandling = JsonNumberHandling.AllowNamedFloatingPointLiterals,
        WriteIndented = false,
    };

    public static byte[] Serialize(Response response) => JsonSerializer.SerializeToUtf8Bytes(response, Options);

    public static string SerializeIndented(Response response) =>
        JsonSerializer.Serialize(response, new JsonSerializerOptions(Options) { WriteIndented = true });

    public static Request? ParseRequest(byte[] utf8) => JsonSerializer.Deserialize<Request>(utf8, Options);
}

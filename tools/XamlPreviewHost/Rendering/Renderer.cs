using System.Diagnostics;
using System.Windows;
using System.Windows.Media;
using System.Windows.Threading;
using XamlPreviewHost.Host;
using XamlPreviewHost.Protocol;
using XamlPreviewHost.Util;
using RenderOptions = XamlPreviewHost.Protocol.RenderOptions;

namespace XamlPreviewHost.Rendering;

/// <summary>
/// One render = preprocess -> load -> host -> layout -> PNG + element map. Must run on the WPF dispatcher thread.
/// The last rendered tree is kept (for hitTest) until the next render starts, then released and the GC is forced
/// (RenderTargetBitmap-heavy workloads otherwise grow the working set).
/// </summary>
internal sealed class Renderer : IDisposable
{
    private const double MaxDip = 4096;
    private const int MaxPixels = 4096;
    private const int MaxSourceMap = 5000;

    private readonly FontCatalog? fonts;

    public Renderer(FontCatalog? fonts = null) => this.fonts = fonts;

    private readonly TypeResolver resolver = new();
    private readonly AssemblyContext assemblies = new();
    private readonly ResourceLoader resources = new();
    private readonly TempPngs tempFiles = new();
    private readonly GcPolicy gc = new();

    /// <summary>Per-session last render state (v2). The implicit v1 session has the key "". Resource caches stay global.</summary>
    private sealed class SessionState
    {
        public HostRoot? Last;
        public HashSet<string> Uids = new();
        public List<ElementDto> Elements = new();
        public long Touched;
        public bool ImageFiles;
    }

    private const int MaxSessions = 6; // each session keeps one rendered visual tree alive; bounded for 4 GB machines
    private readonly Dictionary<string, SessionState> sessions = new(StringComparer.Ordinal);
    private SessionState cur = new();
    private long touchClock;

    public int SessionCount => sessions.Count;
    public IEnumerable<string> SessionIds => sessions.Keys;

    private SessionState SessionFor(string? id)
    {
        string key = id ?? "";
        if (!sessions.TryGetValue(key, out var s))
        {
            s = new SessionState();
            sessions[key] = s;
            while (sessions.Count > MaxSessions)
            {
                string? oldest = null;
                long best = long.MaxValue;
                foreach (var kv in sessions)
                    if (kv.Key != key && kv.Value.Touched < best) { best = kv.Value.Touched; oldest = kv.Key; }
                if (oldest == null) break;
                Release(sessions[oldest]);
                sessions.Remove(oldest);
            }
        }
        s.Touched = ++touchClock;
        return s;
    }

    public bool CloseSession(string? id)
    {
        string key = id ?? "";
        if (!sessions.TryGetValue(key, out var s)) return false;
        Release(s);
        sessions.Remove(key);
        return true;
    }

    public Response Render(Request req, Func<bool> isStale)
    {
        var sw = Stopwatch.StartNew();
        var warnings = new List<string>();
        var resp = new Response { Type = "render", Id = req.Id, SessionId = req.SessionId };
        cur = SessionFor(req.SessionId);
        ReleaseLast();
        PathResolver.ImageFileUsed = false;
        try
        {
            RenderCore(req, resp, warnings, isStale);
        }
        catch (OperationCanceledException)
        {
            resp.Ok = false;
            resp.Cancelled = true;
            resp.Error = new ErrorDto("cancelled", "Superseded by a newer request.");
        }
        catch (OutOfMemoryException)
        {
            resp.Ok = false;
            resp.Restart = true;
            resp.Hint = "restart: out of memory";
            resp.Error = new ErrorDto("oom", "Out of memory while rendering (try a lower DPI or smaller size).");
        }
        catch (RenderFailure f)
        {
            resp.Ok = false;
            resp.Error = new ErrorDto(f.Kind, f.Message);
        }
        catch (Exception e)
        {
            Log.Write("render failed: " + e);
            resp.Ok = false;
            resp.Error = new ErrorDto(e is IOException or UnauthorizedAccessException ? "io" : "internal", e.GetType().Name + ": " + e.Message)
            {
                ExceptionType = e.GetType().FullName,
                Detail = XamlLoader.Chain(e),
            };
        }
        SourceExpansion.Current = null;
        cur.ImageFiles = PathResolver.ImageFileUsed;
        if (!resp.Ok) ReleaseLast();
        if (req.LoadAssemblies && req.Trusted) assemblies.ReportMissing(warnings);
        resp.Warnings = warnings;
        resp.ElapsedMs = sw.ElapsedMilliseconds;
        return resp;
    }

    public Response HitTest(Request req)
    {
        var r = new Response { Type = "hitTest", Id = req.Id, SessionId = req.SessionId };
        sessions.TryGetValue(req.SessionId ?? "", out var st);
        var last = st?.Last;
        if (last == null || req.X == null || req.Y == null)
        {
            r.Ok = false;
            r.Error = new ErrorDto("argument", last == null ? "Nothing has been rendered yet." : "x and y are required.");
            return r;
        }
        st!.Touched = ++touchClock;
        r.Chain = HitTester.Hit(last.Outer, new Point(req.X.Value, req.Y.Value), st.Uids, st.Elements);
        r.Uid = r.Chain.Count > 0 ? r.Chain[0] : null;
        r.Ok = true;
        return r;
    }

    public void Dispose()
    {
        foreach (var s in sessions.Values) Release(s);
        sessions.Clear();
        DeleteTempFiles();
    }

    public void DeleteTempFiles() => tempFiles.DeleteAll();

    private void ReleaseLast() => Release(cur);

    private void Release(SessionState s)
    {
        bool had = s.Last != null;
        s.Last?.Dispose();
        s.Last = null;
        s.Uids = new HashSet<string>();
        s.Elements = new List<ElementDto>();
        if (!had) return;
        long ws = 0;
        try
        {
            using var p = System.Diagnostics.Process.GetCurrentProcess();
            ws = p.WorkingSet64 / (1024 * 1024);
        }
        catch { /* unknown */ }
        var collect = gc.OnRelease(s.ImageFiles, ws);
        s.ImageFiles = false;
        if (collect == GcPolicy.Collect.Blocking)
        {
            GC.Collect(2, GCCollectionMode.Forced, true);
            GC.WaitForPendingFinalizers();
        }
        else if (collect == GcPolicy.Collect.Background) GC.Collect(2, GCCollectionMode.Forced, false);
    }

    private static bool GridPolyfillWanted(RenderOptions opt, int wpfMajor) => (opt.GridShorthand ?? "auto").ToLowerInvariant() switch
    {
        "always" => true,
        "never" => false,
        _ => wpfMajor < 10,
    };

    /// <summary>ThemeMode (root Window, else Application/App.xaml) → Fluent dictionary merged at the lowest precedence. Mirrors ThemeModes docs.</summary>
    private static void ApplyTheme(Request req, string text, ResourceDictionary priv, List<string> warnings, int wpfMajor)
    {
        string? win = ThemeModes.ReadRaw(text, "Window");
        string? app = ThemeModes.ReadRaw(text, "Application");
        if (app == null && !string.IsNullOrWhiteSpace(req.AppXamlPath) && !new PathResolver(Path.GetDirectoryName(req.XamlPath), req.ProjectDir).IsBlocked(req.AppXamlPath))
        {
            try { if (File.Exists(req.AppXamlPath)) app = ThemeModes.ReadRaw(File.ReadAllText(req.AppXamlPath).TrimStart('\uFEFF'), "Application"); }
            catch { /* unreadable App.xaml: no theme */ }
        }
        foreach (var raw in new[] { win, app })
            if (raw != null && !raw.StartsWith('{') && ThemeModes.Normalize(raw) == null)
                warnings.Add("ThemeMode=\"" + raw + "\" is not one of Light, Dark, System, None; ignored.");
        string mode = ThemeModes.Effective(win, app);
        string? forced = ViewOverrides.Theme(req.Theme);
        if (forced != null) mode = forced; // the editor's Theme switch wins over the document
        if (mode == "None") return;
        if (wpfMajor < 9)
        {
            warnings.Add("ThemeMode=\"" + mode + "\" needs WPF of .NET 9 or newer; this host runs WPF " + wpfMajor + ", so the default Aero2 theme is used.");
            return;
        }
        string? uri = ThemeModes.FluentUri(mode);
        if (uri == null) return;
        try
        {
            priv.MergedDictionaries.Insert(0, new ResourceDictionary { Source = new Uri(uri, UriKind.Absolute) });
            if (mode == "System") warnings.Add("ThemeMode=\"System\": Fluent.xaml follows the Windows theme of the machine running the preview.");
        }
        catch (Exception e)
        {
            warnings.Add("The Fluent theme could not be loaded (" + e.GetType().Name + ": " + e.Message + "); the default Aero2 theme is used.");
        }
    }

    private static void ThrowIfStale(Func<bool> isStale)
    {
        if (isStale()) throw new OperationCanceledException();
    }

    private void RenderCore(Request req, Response resp, List<string> warnings, Func<bool> isStale)
    {
        var opt = req.Options ?? new RenderOptions();
        double dpi = Math.Clamp(req.Dpi ?? 96, 48, 384);
        string bg = (req.Background ?? "transparent").ToLowerInvariant();

        // ---- input
        string? xamlPath = null;
        if (!string.IsNullOrWhiteSpace(req.XamlPath))
        {
            try { xamlPath = Path.GetFullPath(req.XamlPath); }
            catch { xamlPath = null; }
        }
        string text;
        if (req.XamlText != null) text = req.XamlText;
        else if (xamlPath != null) text = File.ReadAllText(xamlPath);
        else throw new RenderFailure("argument", "Neither xamlText nor xamlPath was given.");
        text = text.TrimStart('\uFEFF');

        string? xamlDir = xamlPath != null ? Path.GetDirectoryName(xamlPath) : null;
        string? projectDir = !string.IsNullOrWhiteSpace(req.ProjectDir) ? req.ProjectDir : xamlDir;
        var paths = new PathResolver(xamlDir, projectDir);

        // ---- phase 2: project assemblies (trusted workspaces only)
        bool trusted = req.Trusted;
        if (req.LoadAssemblies && !trusted)
            warnings.Add("Project assemblies were not loaded: the workspace is not trusted.");
        var status = req.LoadAssemblies ? AssemblyStatus.Untrusted : AssemblyHints.FromState(req.AssemblyState);
        string? loadError = null;
        if (req.LoadAssemblies && trusted)
        {
            var load = assemblies.Ensure(req, resolver, warnings);
            status = load.Loaded ? AssemblyStatus.Loaded : load.Error != null ? AssemblyStatus.Failed : AssemblyStatus.NotBuilt;
            loadError = load.Error;
            if (assemblies.RestartNeeded)
            {
                resp.Restart = true;
                resp.Hint = "restart: project assemblies changed";
            }
        }
        bool asmActive = req.LoadAssemblies && trusted && assemblies.LoadedCount > 0;
        bool restrictive = !trusted;
        string reason = AssemblyHints.Reason(status, loadError);
        ThrowIfStale(isStale);

        // ---- runtime facts that drive polyfills (options.emulateWpfMajor lets a newer host act like an older one: self-tests)
        int wpfMajor = RuntimeFacts.EffectiveWpfMajor(opt.EmulateWpfMajor);

        // ---- resources + document
        var priv = new ResourceDictionary();
        var app = Application.Current;
        LoadOutcome outcome;
        app.Resources.MergedDictionaries.Add(priv); // parse-time {StaticResource} lookups need Application scope; removed right after Load
        try
        {
            var session = resources.Begin(priv, paths, resolver, warnings, asmActive, restrictive);
            session.AssemblyReason = reason;
            session.WpfMajor = wpfMajor;

            var catalog = new SourceCatalog(req.SourceTypes, req.SourceBuffers, (req.ProjectDirs ?? new()).Append(projectDir));
            var placeholders = new HashSet<PlaceholderInfo>();
            SourceContext? sources = null;
            if (!catalog.IsEmpty)
            {
                sources = new SourceContext
                {
                    Catalog = catalog, Resolver = resolver, AppResources = priv, Resources = session, Warnings = warnings, Restrictive = restrictive,
                    Template = new PreprocessOptions
                    {
                        AllowExternalPack = asmActive, AssemblyReason = reason, WpfMajor = wpfMajor, GridShorthandPolyfill = GridPolyfillWanted(opt, wpfMajor),
                        UserFontDirFor = fonts == null ? null : fonts.UserFontDirFor,
                    },
                };
                placeholders = sources.Placeholders;
                sources.Template.Sources = catalog;
                sources.Template.Placeholders = placeholders;
                SourceExpansion.Current = sources;
                session.Sources = catalog;
            }
            session.Placeholders = placeholders;
            resp.PlaceholderSet = placeholders;
            resp.SourceFileSet = sources?.Files;

            ApplyTheme(req, text, priv, warnings, wpfMajor);
            session.AddAppAndListed(req, xamlPath);
            ThrowIfStale(isStale);

            string docText = text;
            var roots = XmlScanner.Scan(text);
            if (roots.Count > 0 && roots[0].Local == "Application")
            {
                docText = ResourceLoader.AppXamlToDictionaryText(text)
                    ?? "<ResourceDictionary xmlns=\"" + TypeResolver.PresentationNs + "\"/>";
                warnings.Add("App.xaml is shown as a resource gallery; error positions refer to the extracted dictionary.");
            }

            var po = new PreprocessOptions
            {
                AssignUids = opt.AssignUids ?? true,
                PromoteDesign = opt.PromoteDesignAttributes ?? true,
                TolerateUnknown = opt.TolerateUnknownTypes ?? true,
                AllowExternalPack = asmActive,
                AssemblyReason = reason,
                WpfMajor = wpfMajor,
                GridShorthandPolyfill = GridPolyfillWanted(opt, wpfMajor),
                UserFontDirFor = fonts == null ? null : fonts.UserFontDirFor,
                StripThemeMode = true, // handled by ApplyTheme (the root Window is never shown, so ThemeMode itself is not applied)
                Sources = sources == null ? null : catalog,
                ContextRoot = projectDir,
                Placeholders = placeholders,
            };
            outcome = XamlLoader.Load(docText, po, resolver, paths, BaseUri(xamlPath, projectDir),
                pre =>
                {
                    sources?.Budget.Reset(); // a retried parse creates the elements again
                    session.AddRefs(pre.DictionaryRefs);
                }, warnings, restrictive);
        }
        catch
        {
            priv.MergedDictionaries.Clear();
            throw;
        }
        finally
        {
            app.Resources.MergedDictionaries.Remove(priv);
        }

        if (outcome.Error != null)
        {
            priv.MergedDictionaries.Clear();
            resp.Ok = false;
            resp.Error = new ErrorDto(outcome.Error.Kind, outcome.Error.Message, outcome.Error.Line, outcome.Error.Col)
            {
                ExceptionType = outcome.Error.ExceptionType,
                Detail = outcome.Error.Detail,
            };
            return;
        }
        ThrowIfStale(isStale);

        // ---- host + layout
        var pre2 = outcome.Pre;
        Brush fg = bg == "dark" ? Brushes.WhiteSmoke : Brushes.Black;
        var host = RootHost.Create(outcome.Root!, priv, pre2, fg, warnings);
        cur.Last = host;

        // W4 view switches (capability viewOverrides): both properties inherit down the visual tree
        var flow = ViewOverrides.Flow(req.FlowDirection);
        if (flow != null) host.Outer.FlowDirection = flow == "rtl" ? System.Windows.FlowDirection.RightToLeft : System.Windows.FlowDirection.LeftToRight;
        var lang = ViewOverrides.Language(req.Language);
        if (lang != null)
        {
            try { host.Outer.Language = System.Windows.Markup.XmlLanguage.GetLanguage(lang); }
            catch (Exception e) { warnings.Add("Language '" + lang + "' was not applied: " + e.Message); }
        }
        else if (!string.IsNullOrWhiteSpace(req.Language)) warnings.Add("Language '" + req.Language + "' is not a valid BCP-47 tag; ignored.");

        var designInstance = pre2.DesignInstance;
        if (asmActive && (opt.DesignDataContext ?? true) && designInstance.HasValue && host.Outer.DataContext == null)
        {
            var di = designInstance.Value;
            Type? t = resolver.Resolve(di.Uri, di.Name);
            if (t == null) warnings.Add("Design DataContext type '" + di.Name + "' was not found in the loaded assemblies; rebuild the project.");
            else host.Outer.DataContext = assemblies.CreateDesignInstance(t, warnings);
        }

        double? rw = req.Width is > 0 ? req.Width : host.W;
        double? rh = req.Height is > 0 ? req.Height : host.H;
        var outer = host.Outer;
        if (rw.HasValue) outer.Width = Math.Min(rw.Value, MaxDip);
        if (rh.HasValue) outer.Height = Math.Min(rh.Value, MaxDip);
        outer.Measure(new Size(rw.HasValue ? Math.Min(rw.Value, MaxDip) : MaxDip, rh.HasValue ? Math.Min(rh.Value, MaxDip) : MaxDip));
        double lw = rw.HasValue ? Math.Min(rw.Value, MaxDip) : outer.DesiredSize.Width;
        double lh = rh.HasValue ? Math.Min(rh.Value, MaxDip) : outer.DesiredSize.Height;
        if (double.IsNaN(lw) || lw < 1 || double.IsNaN(lh) || lh < 1)
        {
            warnings.Add("The document has no intrinsic size; a default size was used (set d:DesignWidth/d:DesignHeight or Width/Height).");
            if (double.IsNaN(lw) || lw < 1) lw = 300;
            if (double.IsNaN(lh) || lh < 1) lh = 300;
        }
        lw = Math.Min(Math.Ceiling(lw), MaxDip);
        lh = Math.Min(Math.Ceiling(lh), MaxDip);
        outer.Arrange(new Rect(0, 0, lw, lh));
        outer.UpdateLayout();
        if (opt.Flush ?? true)
        {
            try
            {
                outer.Dispatcher.Invoke(DispatcherPriority.Background, new Action(() => { }));
                outer.UpdateLayout();
            }
            catch (Exception e)
            {
                Log.Write("flush failed: " + e.Message);
            }
        }
        ThrowIfStale(isStale);

        // ---- capture
        double scale = dpi / 96.0;
        if (lw * scale > MaxPixels || lh * scale > MaxPixels)
        {
            double fit = Math.Min(MaxPixels / lw, MaxPixels / lh);
            warnings.Add("Image size capped at " + MaxPixels + " px: DPI lowered from " + (int)dpi + " to " + (int)(96 * fit) + ".");
            scale = fit;
            dpi = 96 * scale;
        }
        int pw = Math.Max(1, (int)Math.Ceiling(lw * scale));
        int ph = Math.Max(1, (int)Math.Ceiling(lh * scale));
        byte[] png = Capture.Png(outer, lw, lh, pw, ph, dpi, bg);

        long limit = Math.Max(0L, (long)(opt.PngInlineLimitKb ?? 192)) * 1024;
        if (png.Length <= limit || string.IsNullOrWhiteSpace(opt.TempDir))
        {
            resp.PngBase64 = Convert.ToBase64String(png);
        }
        else
        {
            Directory.CreateDirectory(opt.TempDir!);
            string file = Path.Combine(opt.TempDir!, "xaml-preview-" + Environment.ProcessId + "-" + req.Id + ".png");
            File.WriteAllBytes(file, png);
            resp.PngPath = file;
            tempFiles.Add(file);
        }

        // ---- maps
        var uids = new HashSet<string>(pre2.Sources.Select(s => s.Uid), StringComparer.Ordinal);
        int maxEl = Math.Clamp(opt.MaxElements ?? 5000, 100, 20000);
        var elements = ElementMapper.Collect(outer, uids, maxEl, out bool truncated);
        cur.Uids = uids;
        cur.Elements = elements;

        var map = new List<SourceMapDto>(Math.Min(pre2.Sources.Count, MaxSourceMap));
        foreach (var s in pre2.Sources.Take(MaxSourceMap))
        {
            var (sl, sc) = outcome.OrigIndex.ToLineCol(s.Start);
            var (el, ec) = outcome.OrigIndex.ToLineCol(s.End);
            var (tl, tc) = outcome.OrigIndex.ToLineCol(s.TagEnd);
            map.Add(new SourceMapDto { Uid = s.Uid, StartLine = sl, StartCol = sc, EndLine = el, EndCol = ec, TagEndLine = tl, TagEndCol = tc });
        }

        resp.Ok = true;
        resp.PixelWidth = pw;
        resp.PixelHeight = ph;
        resp.Dpi = Math.Round(dpi, 2);
        resp.Scale = Math.Round(scale, 4);
        resp.LayoutWidth = lw;
        resp.LayoutHeight = lh;
        resp.RootType = host.RootType;
        resp.Elements = elements;
        resp.ElementsTruncated = truncated ? true : null;
        resp.SourceMap = map;
    }

    private static Uri? BaseUri(string? xamlPath, string? projectDir)
    {
        try
        {
            if (xamlPath != null) return new Uri(xamlPath);
            if (!string.IsNullOrWhiteSpace(projectDir)) return new Uri(Path.Combine(Path.GetFullPath(projectDir), "preview.xaml"));
        }
        catch
        {
            // relative URIs then resolve against nothing; absolute rewritten ones still work
        }
        return null;
    }
}

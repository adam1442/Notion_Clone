using System.Windows;
using XamlPreviewHost.Protocol;

namespace XamlPreviewHost.Rendering;

/// <summary>
/// Loads App.xaml's Application.Resources and the listed dictionaries (plus their merged dictionaries, flattened in order)
/// into ONE private dictionary. Parsed dictionaries are cached (bounded, validated by file time + length).
/// Missing files / parse errors are warnings and never abort the render.
/// </summary>
internal sealed class ResourceLoader
{
    private const int MaxEntries = 16;
    private const int MaxDepth = 8;

    private sealed class Entry
    {
        public ResourceDictionary Dict = null!;
        public long Ticks;
        public long Length;
        public long LastUse;
        public List<string> Nested = new();
    }

    private readonly Dictionary<string, Entry> cache = new(StringComparer.OrdinalIgnoreCase);
    private long clock;

    public Session Begin(ResourceDictionary priv, PathResolver paths, TypeResolver tr, List<string> warnings, bool allowExternal, bool restrictive) =>
        new(this, priv, paths, tr, warnings, allowExternal, restrictive);

    public void ClearCache() => cache.Clear();

    private void Store(string key, Entry e)
    {
        if (cache.Count >= MaxEntries)
        {
            string? oldest = null;
            long best = long.MaxValue;
            foreach (var kv in cache)
            {
                if (kv.Value.LastUse < best)
                {
                    best = kv.Value.LastUse;
                    oldest = kv.Key;
                }
            }
            if (oldest != null) cache.Remove(oldest);
        }
        e.LastUse = ++clock;
        cache[key] = e;
    }

    /// <summary>App.xaml -> text of a stand-alone ResourceDictionary containing Application.Resources (null if none).</summary>
    public static string? AppXamlToDictionaryText(string text)
    {
        var roots = XmlScanner.Scan(text);
        if (roots.Count == 0 || roots[0].Local != "Application") return null;
        var root = roots[0];
        var resNode = root.Children.FirstOrDefault(c => c.Local == "Application.Resources");
        if (resNode == null) return null;

        var decls = root.Attrs.Where(a => a.Name == "xmlns" || a.Name.StartsWith("xmlns:", StringComparison.Ordinal) || a.Name.EndsWith(":Ignorable", StringComparison.Ordinal)).ToList();
        static string Render(IEnumerable<XAttr> attrs) =>
            string.Concat(attrs.Select(a => " " + a.Name + "=" + a.Quote + a.Value + a.Quote));

        if (resNode.Children.Count == 1 && resNode.Children[0].Local == "ResourceDictionary")
        {
            var rd = resNode.Children[0];
            var have = new HashSet<string>(rd.Attrs.Select(a => a.Name), StringComparer.Ordinal);
            string extra = Render(decls.Where(a => !have.Contains(a.Name)));
            return text.Substring(rd.TagStart, rd.NameEnd - rd.TagStart) + extra + text.Substring(rd.NameEnd, rd.ElementEnd - rd.NameEnd);
        }
        string inner = resNode.EndTagStart < 0 ? "" : text.Substring(resNode.TagEnd, resNode.EndTagStart - resNode.TagEnd);
        return "<ResourceDictionary" + Render(decls) + ">" + inner + "</ResourceDictionary>";
    }

    public sealed class Session
    {
        private readonly ResourceLoader owner;
        private readonly ResourceDictionary priv;
        private readonly PathResolver paths;
        private readonly TypeResolver tr;
        private readonly List<string> warnings;
        private readonly bool allowExternal;
        private readonly bool restrictive;
        private readonly HashSet<string> visited = new(StringComparer.OrdinalIgnoreCase);

        public string AssemblyReason { get; set; } = AssemblyHints.Reason(AssemblyStatus.NotRequested);
        public int WpfMajor { get; set; } = int.MaxValue;
        /// <summary>Source expansion for dictionaries (templates that use user controls).</summary>
        public SourceCatalog? Sources { get; set; }
        public ICollection<PlaceholderInfo>? Placeholders { get; set; }

        internal Session(ResourceLoader owner, ResourceDictionary priv, PathResolver paths, TypeResolver tr, List<string> warnings, bool allowExternal, bool restrictive)
        {
            this.owner = owner;
            this.priv = priv;
            this.paths = paths;
            this.tr = tr;
            this.warnings = warnings;
            this.allowExternal = allowExternal;
            this.restrictive = restrictive;
        }

        /// <param name="skipPath">The document being previewed (never load it as its own resource).</param>
        public void AddAppAndListed(Request req, string? skipPath)
        {
            string? app = req.AppXamlPath;
            if (string.IsNullOrWhiteSpace(app) && paths.ProjectDir != null) app = Path.Combine(paths.ProjectDir, "App.xaml");
            if (!string.IsNullOrWhiteSpace(app) && !paths.IsBlocked(app) && File.Exists(app) && !SamePath(app, skipPath)) AddFile(app, 0, true);

            if (req.ResourceDictionaries == null) return;
            int n = 0;
            foreach (var p in req.ResourceDictionaries)
            {
                if (++n > 64)
                {
                    warnings.Add("Only the first 64 resource dictionaries are loaded.");
                    break;
                }
                if (string.IsNullOrWhiteSpace(p) || SamePath(p, skipPath)) continue;
                AddFile(p, 0, false);
            }
        }

        public void AddRefs(IEnumerable<string> refs)
        {
            foreach (var r in refs) AddFile(r, 1, false);
        }

        private static bool SamePath(string a, string? b)
        {
            if (b == null) return false;
            try { return string.Equals(Path.GetFullPath(a), Path.GetFullPath(b), StringComparison.OrdinalIgnoreCase); }
            catch { return false; }
        }

        private void AddFile(string path, int depth, bool isApp)
        {
            if (paths.IsBlocked(path))
            {
                warnings.Add("Resource '" + path + "' skipped: network access is disabled.");
                return;
            }
            string full;
            try { full = Path.GetFullPath(path); }
            catch
            {
                warnings.Add("Invalid resource path '" + path + "'.");
                return;
            }
            string name = Path.GetFileName(full);
            if (!visited.Add(full + (isApp ? "#app" : ""))) return;
            if (depth > MaxDepth)
            {
                warnings.Add(name + ": merged dictionaries are nested too deeply.");
                return;
            }
            if (!File.Exists(full))
            {
                warnings.Add("Resource file not found: " + full);
                return;
            }

            var info = new FileInfo(full);
            string key = full + (isApp ? "#app" : "") + (allowExternal ? "|asm" : "|no") + (restrictive ? "|r" : "|p") + Sources?.Signature;
            if (owner.cache.TryGetValue(key, out var hit) && hit.Ticks == info.LastWriteTimeUtc.Ticks && hit.Length == info.Length)
            {
                foreach (var n in hit.Nested) AddFile(n, depth + 1, false);
                priv.MergedDictionaries.Add(hit.Dict);
                hit.LastUse = ++owner.clock;
                return;
            }

            string text = File.ReadAllText(full).TrimStart('\uFEFF');
            if (isApp)
            {
                string? converted = AppXamlToDictionaryText(text);
                if (converted == null) return; // App.xaml without Application.Resources
                text = converted;
            }

            var opts = new PreprocessOptions { AssignUids = false, PromoteDesign = false, TolerateUnknown = true, AllowExternalPack = allowExternal, AssemblyReason = AssemblyReason, WpfMajor = WpfMajor, Sources = Sources, ContextRoot = paths.ProjectDir, Placeholders = Placeholders };
            var nested = new List<string>();
            var local = new List<string>();
            var outcome = XamlLoader.Load(
                text, opts, tr, new PathResolver(info.DirectoryName, paths.ProjectDir), new Uri(full),
                pre =>
                {
                    foreach (var r in pre.DictionaryRefs)
                    {
                        if (!nested.Contains(r)) nested.Add(r);
                        AddFile(r, depth + 1, false);
                    }
                },
                local, restrictive);

            foreach (var w in local) warnings.Add(name + ": " + w);
            if (outcome.Error != null)
            {
                string where = outcome.Error.Line.HasValue ? "(" + outcome.Error.Line + ")" : "";
                warnings.Add(name + where + ": " + outcome.Error.Message);
                return;
            }
            if (outcome.Root is ResourceDictionary rd)
            {
                priv.MergedDictionaries.Add(rd);
                owner.Store(key, new Entry { Dict = rd, Ticks = info.LastWriteTimeUtc.Ticks, Length = info.Length, Nested = nested });
            }
            else
            {
                warnings.Add(name + ": root element is " + (outcome.Root?.GetType().Name ?? "null") + ", expected ResourceDictionary.");
            }
        }
    }
}

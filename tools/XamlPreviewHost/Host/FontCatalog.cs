using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Windows;
using System.Windows.Media;
using Microsoft.Win32;
using XamlPreviewHost.Protocol;
using XamlPreviewHost.Rendering;
using XamlPreviewHost.Util;

namespace XamlPreviewHost.Host;

/// <summary>
/// Installed fonts as the preview can use them (protocol v2 <c>listFonts</c>).
///  * system: <see cref="Fonts.SystemFontFamilies"/> (WPF's own view, DirectWrite based)
///  * user:   %LOCALAPPDATA%\Microsoft\Windows\Fonts and HKCU\...\Fonts files that WPF did NOT list. Whether WPF enumerates per-user fonts could not be
///            verified from the sources available while writing this (HYPOTHESIS: some Win10 builds hide them from WPF's name lookup), so the files are
///            read explicitly and — when WPF cannot resolve a family name — the preprocessor rewrites it to file:///…/Fonts/#Family (see UserFontDirFor).
///  * project: *.ttf|*.otf|*.ttc|*.otc below the project directory.
/// The result is cached for the host's lifetime (a new <c>refresh</c> or a changed signature rebuilds it).
/// Monospace heuristic: advance width of 'i' equals the advance of 'W' in the regular face (GlyphTypeface), else post.isFixedPitch for files read by hand.
/// Glyph typefaces are only loaded within a time budget (2.5 s); families past it report isMonospace/isSymbol = null.
/// </summary>
internal sealed class FontCatalog
{
    private const int GlyphBudgetMs = 2500;
    private List<FontFamilyDto>? cache;
    private string cacheProject = "";
    private string? cacheSignature;
    private HashSet<string>? systemNames;
    private Dictionary<string, string>? userOnlyDirs; // family (case-insens.) -> directory with the font file

    public static string UserFontDir =>
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "Windows", "Fonts");

    public static string SystemFontDir => Environment.GetFolderPath(Environment.SpecialFolder.Fonts);

    // ------------------------------------------------------------------ signature (cheap: no glyph/DirectWrite work)

    public static string Signature(string? projectDir)
    {
        var sb = new StringBuilder();
        try
        {
            foreach (var d in new[] { SystemFontDir, UserFontDir })
            {
                int n = 0;
                long newest = 0;
                if (Directory.Exists(d))
                    foreach (var f in Directory.EnumerateFiles(d))
                    {
                        n++;
                        long t = File.GetLastWriteTimeUtc(f).Ticks;
                        if (t > newest) newest = t;
                    }
                sb.Append(n).Append(':').Append(newest).Append('|');
            }
            if (OperatingSystem.IsWindows())
            {
                foreach (var hive in new[] { Registry.CurrentUser, Registry.LocalMachine })
                {
                    using var k = hive.OpenSubKey(@"Software\Microsoft\Windows NT\CurrentVersion\Fonts") ?? hive.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts");
                    sb.Append(k?.ValueCount ?? -1).Append('|');
                }
            }
            if (!string.IsNullOrWhiteSpace(projectDir))
            {
                int n = 0;
                long newest = 0;
                foreach (var f in ProjectFontFiles(projectDir!))
                {
                    n++;
                    long t = File.GetLastWriteTimeUtc(f).Ticks;
                    if (t > newest) newest = t;
                }
                sb.Append('p').Append(n).Append(':').Append(newest);
            }
        }
        catch (Exception e)
        {
            sb.Append("err:").Append(e.GetType().Name);
        }
        return Convert.ToHexString(SHA1.HashData(Encoding.UTF8.GetBytes(sb.ToString())))[..16].ToLowerInvariant();
    }

    private static readonly HashSet<string> SkipDirs = new(StringComparer.OrdinalIgnoreCase) { "bin", "obj", "node_modules", ".git", ".vs", "packages" };

    public static IEnumerable<string> ProjectFontFiles(string root)
    {
        var stack = new Stack<(string Dir, int Depth)>();
        stack.Push((root, 0));
        int seen = 0;
        while (stack.Count > 0 && seen < 4000)
        {
            var (dir, depth) = stack.Pop();
            IEnumerable<string> files;
            try { files = Directory.EnumerateFiles(dir).ToList(); }
            catch { continue; }
            foreach (var f in files)
            {
                seen++;
                if (FontNameReader.IsFontFile(f)) yield return f;
            }
            if (depth >= 5) continue;
            try
            {
                foreach (var sub in Directory.EnumerateDirectories(dir))
                    if (!SkipDirs.Contains(Path.GetFileName(sub))) stack.Push((sub, depth + 1));
            }
            catch { /* unreadable */ }
        }
    }

    // ------------------------------------------------------------------ list

    public Response List(Request req)
    {
        var sw = Stopwatch.StartNew();
        string project = req.ProjectDir ?? "";
        var notes = new List<string>();
        string sig = Signature(req.ProjectDir);
        if (cache == null || req.Refresh == true || cacheProject != project || cacheSignature != sig)
        {
            cache = Build(req.ProjectDir, notes);
            cacheProject = project;
            cacheSignature = sig;
        }
        return new Response
        {
            Type = "listFonts", Id = req.Id, Ok = true, SessionId = req.SessionId,
            Families = cache, Signature = sig, Notes = notes.Count > 0 ? notes : null, ElapsedMs = sw.ElapsedMilliseconds,
        };
    }

    private List<FontFamilyDto> Build(string? projectDir, List<string> notes, bool light = false)
    {
        var map = new Dictionary<string, FontFamilyDto>(StringComparer.OrdinalIgnoreCase);
        var glyphClock = Stopwatch.StartNew();
        var sysNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        // ---- system (WPF's view)
        try
        {
            foreach (var ff in Fonts.SystemFontFamilies)
            {
                string name = ff.Source;
                if (string.IsNullOrEmpty(name) || map.ContainsKey(name)) continue;
                var dto = new FontFamilyDto { Name = name, Source = "system" };
                var loc = new List<string>();
                try
                {
                    foreach (var kv in ff.FamilyNames)
                        if (!string.Equals(kv.Value, name, StringComparison.OrdinalIgnoreCase) && !loc.Contains(kv.Value)) loc.Add(kv.Value);
                }
                catch { /* names are optional */ }
                if (loc.Count > 0) dto.LocalizedNames = loc;
                if (!light) try
                {
                    Typeface? regular = null;
                    foreach (var tf in ff.GetTypefaces())
                    {
                        dto.Faces.Add(new FaceDto { Weight = tf.Weight.ToOpenTypeWeight(), Style = tf.Style.ToString(), Stretch = tf.Stretch.ToString() });
                        if (regular == null && tf.Weight == FontWeights.Normal && tf.Style == FontStyles.Normal && tf.Stretch == FontStretches.Normal) regular = tf;
                    }
                    regular ??= ff.GetTypefaces().FirstOrDefault();
                    if (regular != null && glyphClock.ElapsedMilliseconds < GlyphBudgetMs && regular.TryGetGlyphTypeface(out var g))
                    {
                        dto.IsSymbol = g.Symbol;
                        if (!g.Symbol && g.CharacterToGlyphMap.TryGetValue('i', out var gi) && g.CharacterToGlyphMap.TryGetValue('W', out var gw))
                            dto.IsMonospace = Math.Abs(g.AdvanceWidths[gi] - g.AdvanceWidths[gw]) < 0.0005;
                    }
                }
                catch (Exception e)
                {
                    Log.Write("font face enumeration failed for " + name + ": " + e.Message);
                }
                map[name] = dto;
                sysNames.Add(name);
                if (dto.LocalizedNames != null) foreach (var l in dto.LocalizedNames) sysNames.Add(l);
            }
        }
        catch (Exception e)
        {
            notes.Add("Fonts.SystemFontFamilies failed: " + e.GetType().FullName + ": " + e.Message);
        }
        if (glyphClock.ElapsedMilliseconds >= GlyphBudgetMs) notes.Add("Glyph inspection stopped after " + GlyphBudgetMs + " ms: isMonospace/isSymbol are unknown for the remaining families.");
        systemNames = sysNames;

        // ---- per-user fonts that WPF did not list
        var userDirs = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        var userFiles = new List<string>();
        try
        {
            if (Directory.Exists(UserFontDir)) userFiles.AddRange(Directory.EnumerateFiles(UserFontDir).Where(FontNameReader.IsFontFile));
            if (OperatingSystem.IsWindows())
            {
                using var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows NT\CurrentVersion\Fonts");
                if (k != null)
                    foreach (var vn in k.GetValueNames())
                    {
                        if (k.GetValue(vn) is string p && Path.IsPathRooted(p) && File.Exists(p) && FontNameReader.IsFontFile(p) &&
                            !userFiles.Contains(p, StringComparer.OrdinalIgnoreCase) && !p.StartsWith(SystemFontDir, StringComparison.OrdinalIgnoreCase))
                            userFiles.Add(p);
                    }
            }
        }
        catch (Exception e)
        {
            notes.Add("Per-user font scan failed: " + e.GetType().Name + ": " + e.Message);
        }
        int userHidden = 0;
        foreach (var f in userFiles)
            foreach (var face in FontNameReader.ReadFile(f))
            {
                if (face.Families.Count == 0) continue;
                string main = face.Families[^1].Length > 0 && face.Families.Count > 1 ? face.Families[0] : face.Families[0];
                bool wpfKnows = face.Families.Any(sysNames.Contains);
                if (wpfKnows) continue;
                userHidden++;
                foreach (var n in face.Families) userDirs[n] = Path.GetDirectoryName(f)!;
                AddFace(map, main, face, "user");
            }
        if (userHidden > 0) notes.Add(userHidden + " per-user font face(s) are installed but not listed by WPF's Fonts.SystemFontFamilies; the preview loads them from their files.");
        userOnlyDirs = userDirs;

        // ---- project fonts
        if (!light && !string.IsNullOrWhiteSpace(projectDir))
            foreach (var f in ProjectFontFiles(projectDir!))
                foreach (var face in FontNameReader.ReadFile(f))
                    if (face.Families.Count > 0) AddFace(map, face.Families[0], face, "project");

        return map.Values.OrderBy(x => x.Name, StringComparer.CurrentCultureIgnoreCase).ToList();
    }

    private static void AddFace(Dictionary<string, FontFamilyDto> map, string name, FontFace face, string source)
    {
        if (!map.TryGetValue(name, out var dto))
        {
            dto = new FontFamilyDto { Name = name, Source = source, IsMonospace = face.FixedPitch, IsSymbol = face.Symbol };
            var loc = face.Families.Where(n => !string.Equals(n, name, StringComparison.OrdinalIgnoreCase)).Distinct().ToList();
            if (loc.Count > 0) dto.LocalizedNames = loc;
            map[name] = dto;
        }
        dto.Faces.Add(new FaceDto { Weight = face.Weight, Style = face.Italic ? "Italic" : "Normal", Stretch = "Normal" });
    }

    // ------------------------------------------------------------------ used by the preprocessor

    /// <summary>Folder of the font file when <paramref name="family"/> is installed per-user but invisible to WPF; null otherwise (also: "not installed").</summary>
    public string? UserFontDirFor(string family)
    {
        try
        {
            EnsureNames();
            return userOnlyDirs != null && userOnlyDirs.TryGetValue(family, out var d) ? d : null;
        }
        catch
        {
            return null;
        }
    }

    private void EnsureNames()
    {
        if (userOnlyDirs != null) return;
        Build(null, new List<string>(), light: true); // names only: no typefaces, no glyph work, no project scan
    }

    public bool? IsSystemFamily(string family)
    {
        try
        {
            EnsureNames();
            return systemNames?.Contains(family);
        }
        catch
        {
            return null;
        }
    }
}

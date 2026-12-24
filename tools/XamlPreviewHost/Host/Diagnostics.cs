using System.Diagnostics;
using System.Security.Principal;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Markup;
using System.Windows.Media;
using Microsoft.Win32;
using XamlPreviewHost.Protocol;
using XamlPreviewHost.Rendering;

namespace XamlPreviewHost.Host;

/// <summary>
/// <c>selfDiagnostics</c> (and <c>--diagnostics</c> on the command line): a deterministic report of what the spawned host process can really see —
/// runtime, WPF, bitness, user/elevation/session, environment, font counts and a RENDER PROBE that measures the same text with a requested
/// font, Segoe UI and a deliberately missing font. The requested font was applied if its measured width differs from the missing font's width,
/// or the glyph typeface WPF resolved belongs to the requested family (the fallback font itself); otherwise WPF fell back (font not found /
/// not accessible). Every exception is reported with its type + message.
/// </summary>
internal static class Diagnostics
{
    private const string ProbeText = "The quick brown fox WWWiii 0123 مرحبا";
    private const string MissingFont = "Kekenik Missing Font 7QZ";

    private static readonly string[] SafeEnv =
    {
        "DOTNET_ROLL_FORWARD", "DOTNET_DISABLE_GUI_ERRORS", "DOTNET_ROOT", "DOTNET_ROOT(x86)", "DOTNET_CLI_TELEMETRY_OPTOUT", "DOTNET_NOLOGO",
        "PROCESSOR_ARCHITECTURE", "SESSIONNAME", "OS", "USERDOMAIN",
    };

    private static readonly string[] PresenceEnv = { "SystemRoot", "windir", "LOCALAPPDATA", "APPDATA", "USERPROFILE", "TEMP", "TMP", "PATH", "ProgramFiles", "COMPUTERNAME" };

    public static Response Run(Request req, FontCatalog fonts)
    {
        var sw = Stopwatch.StartNew();
        var items = new List<DiagItemDto>();
        void Add(string section, string key, string value, string status = "info") => items.Add(new DiagItemDto { Section = section, Key = key, Value = value, Status = status });
        void Guard(string section, string what, Action a)
        {
            try { a(); }
            catch (Exception e) { Add(section, what, e.GetType().FullName + ": " + e.Message, "fail"); }
        }

        // ---- host / runtime
        Guard("Host", "host", () =>
        {
            Add("Host", "executable", Environment.ProcessPath ?? "?");
            Add("Host", "host version", typeof(Diagnostics).Assembly.GetName().Version?.ToString(3) ?? "?");
            Add("Host", "runtime", RuntimeFacts.Framework);
            Add("Host", "WPF assembly", typeof(Window).Assembly.GetName().Version + " (major " + RuntimeFacts.WpfMajor + ")", RuntimeFacts.WpfMajor >= 10 ? "ok" : "warn");
            Add("Host", "process / OS bitness", RuntimeFacts.ProcessArch + " / " + (Environment.Is64BitOperatingSystem ? "64-bit OS" : "32-bit OS"));
            Add("Host", "OS", System.Runtime.InteropServices.RuntimeInformation.OSDescription + " (" + Environment.OSVersion.Version + ")");
            Add("Host", "culture", System.Globalization.CultureInfo.CurrentCulture.Name + " / UI " + System.Globalization.CultureInfo.CurrentUICulture.Name);
            bool inv = AppContext.TryGetSwitch("System.Globalization.Invariant", out var invOn) && invOn;
            string cultureProbe;
            try { cultureProbe = System.Globalization.CultureInfo.GetCultureInfo("fa-IR").Name + " ok"; }
            catch (Exception e) { cultureProbe = e.GetType().Name + ": " + e.Message; }
            Add("Host", "invariant globalization / fa-IR culture", inv + " / " + cultureProbe, inv ? "warn" : "ok");
        });
        Guard("Process", "process", () =>
        {
            using var p = Process.GetCurrentProcess();
            Add("Process", "pid / session id", Environment.ProcessId + " / " + p.SessionId + (p.SessionId == 0 ? " (session 0: services have no access to user fonts)" : ""), p.SessionId == 0 ? "fail" : "ok");
            Add("Process", "user", Environment.UserDomainName + "\\" + Environment.UserName);
            Add("Process", "interactive", Environment.UserInteractive.ToString());
            Add("Process", "working set", (p.WorkingSet64 / (1024 * 1024)) + " MB");
            if (OperatingSystem.IsWindows())
            {
                using var id = WindowsIdentity.GetCurrent();
                bool admin = new WindowsPrincipal(id).IsInRole(WindowsBuiltInRole.Administrator);
                Add("Process", "elevated (admin)", admin.ToString(), "info");
                Add("Process", "impersonation level", id.ImpersonationLevel.ToString());
            }
        });

        // ---- environment (names + whether set; values only for non-secret ones)
        foreach (var n in SafeEnv)
            Add("Environment", n, Environment.GetEnvironmentVariable(n) ?? "(not set)");
        foreach (var n in PresenceEnv)
        {
            string? v = Environment.GetEnvironmentVariable(n);
            bool path = n is "PATH";
            Add("Environment", n, v == null ? "(MISSING)" : path ? "(set, " + v.Length + " chars)" : n is "COMPUTERNAME" ? "(set)" : v, v == null && n is "SystemRoot" or "windir" or "LOCALAPPDATA" or "APPDATA" or "USERPROFILE" ? "fail" : "info");
        }

        // ---- fonts
        FontFamilyDto[]? listed = null;
        Guard("Fonts", "Fonts.SystemFontFamilies", () =>
        {
            var t = Stopwatch.StartNew();
            int n = Fonts.SystemFontFamilies.Count;
            Add("Fonts", "Fonts.SystemFontFamilies", n + " families in " + t.ElapsedMilliseconds + " ms", n > 0 ? "ok" : "fail");
        });
        Guard("Fonts", "directories", () =>
        {
            Add("Fonts", "system font dir", FontCatalog.SystemFontDir + " — " + Count(FontCatalog.SystemFontDir) + " files");
            string u = FontCatalog.UserFontDir;
            Add("Fonts", "per-user font dir", u + " — " + (Directory.Exists(u) ? Count(u) + " files" : "(missing)"));
            if (OperatingSystem.IsWindows())
            {
                using var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows NT\CurrentVersion\Fonts");
                Add("Fonts", "HKCU font registry values", (k?.ValueCount ?? 0).ToString());
            }
        });
        Guard("Fonts", "catalog", () =>
        {
            var l = fonts.List(new Request { Id = 0, ProjectDir = req.ProjectDir, Refresh = req.Refresh });
            listed = l.Families?.ToArray();
            int user = listed?.Count(f => f.Source == "user") ?? 0;
            Add("Fonts", "families (system / user-only / project)", (listed?.Count(f => f.Source == "system") ?? 0) + " / " + user + " / " + (listed?.Count(f => f.Source == "project") ?? 0) + " in " + l.ElapsedMs + " ms");
            if (user > 0)
            {
                var (status, value) = FontReport.UserOnlyFonts(listed!.Where(f => f.Source == "user").Select(f => f.Name));
                Add("Fonts", "per-user fonts invisible to WPF", value, status);
            }
            if (l.Notes != null) foreach (var note in l.Notes) Add("Fonts", "note", note, FontReport.NoteStatus(note));
        });

        // ---- render probe
        var probes = new List<FontProbeDto>();
        var names = new List<string>();
        if (req.Fonts != null) names.AddRange(req.Fonts.Where(f => !string.IsNullOrWhiteSpace(f)));
        if (!names.Contains("Segoe UI", StringComparer.OrdinalIgnoreCase)) names.Add("Segoe UI");
        names.Add(MissingFont);
        double baseline = 0;
        try { baseline = MeasureXaml(MissingFont, out _, out _); } catch { /* reported per probe */ }
        foreach (var name in names.Take(8))
        {
            var pr = new FontProbeDto { Font = name, BaselineWidth = baseline };
            try
            {
                pr.Width = MeasureXaml(name, out string? resolved, out var families);
                pr.Resolved = resolved;
                pr.Applied = name != MissingFont && FontReport.Applied(name, pr.Width, baseline, families);
                pr.Note = name == MissingFont ? "deliberately missing: this width is the fallback width"
                    : pr.Applied && FontReport.WidthDiffers(pr.Width, baseline) ? "applied (width differs from the fallback)"
                    : pr.Applied ? "applied (the resolved glyph typeface is the requested family; same width because it is the fallback or metrically identical to it)"
                    : "same width as the fallback — either the font is not found/accessible or it is metrically identical to the fallback";
            }
            catch (Exception e)
            {
                pr.Note = "FAILED " + e.GetType().FullName + ": " + e.Message;
            }
            probes.Add(pr);
        }
        foreach (var pr in probes)
            Add("Probe", pr.Font, "width " + pr.Width.ToString("0.0") + " (fallback " + pr.BaselineWidth.ToString("0.0") + ") → " + pr.Note + (pr.Resolved != null ? " [" + pr.Resolved + "]" : ""),
                pr.Note?.StartsWith("FAILED") == true ? "fail" : pr.Applied || pr.Font == MissingFont ? "ok" : "warn");

        Add("Timing", "elapsed", sw.ElapsedMilliseconds + " ms");
        return new Response
        {
            Type = "selfDiagnostics", Id = req.Id, Ok = true, SessionId = req.SessionId, Diagnostics = items, Probes = probes,
            ElapsedMs = sw.ElapsedMilliseconds, Runtime = RuntimeFacts.Framework, WpfMajor = RuntimeFacts.WpfMajor,
        };
    }

    private static int Count(string dir)
    {
        try { return Directory.EnumerateFiles(dir).Count(); }
        catch { return -1; }
    }

    /// <summary>Measures the probe text through the SAME path a preview uses: XamlReader.Parse of a TextBlock with FontFamily="name".</summary>
    private static double MeasureXaml(string family, out string? resolved, out IReadOnlyCollection<string> resolvedFamilies)
    {
        string xaml = "<TextBlock xmlns=\"http://schemas.microsoft.com/winfx/2006/xaml/presentation\" FontSize=\"32\" Text=\"" +
                      XmlText.Encode(ProbeText) + "\" FontFamily=\"" + XmlText.Encode(family) + "\"/>";
        var tb = (TextBlock)XamlReader.Parse(xaml);
        tb.Measure(new Size(double.PositiveInfinity, double.PositiveInfinity));
        resolved = null;
        resolvedFamilies = Array.Empty<string>();
        try
        {
            var tf = new Typeface(tb.FontFamily, FontStyles.Normal, FontWeights.Normal, FontStretches.Normal);
            if (tf.TryGetGlyphTypeface(out var g))
            {
                string fam = g.FamilyNames.Values.FirstOrDefault() ?? "?";
                resolved = fam + " @ " + g.FontUri.LocalPath;
                resolvedFamilies = g.FamilyNames.Values.Concat(g.Win32FamilyNames.Values).ToList();
            }
            else resolved = "no glyph typeface (WPF falls back per character)";
        }
        catch (Exception e)
        {
            resolved = "typeface lookup failed: " + e.GetType().Name + ": " + e.Message;
        }
        return tb.DesiredSize.Width;
    }

    public static string ToText(Response r)
    {
        var sb = new System.Text.StringBuilder();
        string? sec = null;
        foreach (var i in r.Diagnostics ?? new List<DiagItemDto>())
        {
            if (i.Section != sec)
            {
                sec = i.Section;
                sb.AppendLine().AppendLine("[" + sec + "]");
            }
            sb.Append(i.Status switch { "ok" => "  ok   ", "warn" => "  WARN ", "fail" => "  FAIL ", _ => "       " }).Append(i.Key).Append(": ").AppendLine(i.Value);
        }
        return sb.ToString();
    }
}

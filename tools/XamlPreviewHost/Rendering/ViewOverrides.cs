using System.Text.RegularExpressions;

namespace XamlPreviewHost.Rendering;

/// <summary>WPF-free normalisation of the per-session view switches of the editor (protocol v2, capability "viewOverrides").
/// Anything unrecognised is ignored (null) — a bad value never fails a render.</summary>
internal static class ViewOverrides
{
    private static readonly Regex Bcp47 = new(@"^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$", RegexOptions.Compiled);

    /// <summary>"ltr" | "rtl" (case-insensitive) or null.</summary>
    public static string? Flow(string? v)
    {
        var s = v?.Trim().ToLowerInvariant();
        return s is "ltr" or "rtl" ? s : null;
    }

    /// <summary>A syntactically valid BCP-47 tag (e.g. fa-IR) or null.</summary>
    public static string? Language(string? v)
    {
        var s = v?.Trim();
        return !string.IsNullOrEmpty(s) && s.Length <= 35 && Bcp47.IsMatch(s) ? s : null;
    }

    /// <summary>"Light" | "Dark" (the ThemeMode spelling used by ThemeModes) or null.</summary>
    public static string? Theme(string? v)
    {
        var s = v?.Trim().ToLowerInvariant();
        return s switch { "light" => "Light", "dark" => "Dark", _ => null };
    }
}

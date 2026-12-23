namespace XamlPreviewHost.Rendering;

/// <summary>
/// <c>ThemeMode="Light|Dark|System|None"</c> (WPF 9+) on the root Window or on Application (App.xaml). Pure text logic, WPF-free.
/// Mapping mirrors what dotnet/wpf documents for ThemeMode (docs/using-fluent.md, Learn "What's new in WPF for .NET 9"):
///   Light  → PresentationFramework.Fluent;component/Themes/Fluent.Light.xaml
///   Dark   → …/Fluent.Dark.xaml
///   System → …/Fluent.xaml (the combined dictionary "reacts to the system theme")
///   None   → nothing (Aero2). A Window value other than None wins over the Application value; Window=None inherits Application.
/// </summary>
internal static class ThemeModes
{
    public const string FluentBase = "pack://application:,,,/PresentationFramework.Fluent;component/Themes/";

    /// <summary>Canonical spelling or null when the value is not one of the four ThemeMode names.</summary>
    public static string? Normalize(string? v)
    {
        if (v == null) return null;
        switch (v.Trim().ToLowerInvariant())
        {
            case "light": return "Light";
            case "dark": return "Dark";
            case "system": return "System";
            case "none": return "None";
            default: return null;
        }
    }

    /// <summary>Raw ThemeMode attribute text of the root element when it is a &lt;<paramref name="rootLocal"/>&gt; (no prefix check on the attribute).</summary>
    public static string? ReadRaw(string xaml, string rootLocal)
    {
        var roots = XmlScanner.Scan(xaml);
        if (roots.Count == 0 || roots[0].Local != rootLocal) return null;
        var a = roots[0].Attr("ThemeMode");
        return a is { HasValue: true } ? XmlText.Decode(a.Value).Trim() : null;
    }

    public static string? FluentUri(string mode) => mode switch
    {
        "Light" => FluentBase + "Fluent.Light.xaml",
        "Dark" => FluentBase + "Fluent.Dark.xaml",
        "System" => FluentBase + "Fluent.xaml",
        _ => null,
    };

    /// <summary>Effective mode: the window's unless it is None/absent/invalid, then the application's; "None" when nothing applies.</summary>
    public static string Effective(string? window, string? app)
    {
        var w = Normalize(window);
        if (w != null && w != "None") return w;
        var a = Normalize(app);
        return a ?? "None";
    }
}

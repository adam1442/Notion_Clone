using System.Text;

namespace PaintApp.Core.Export;

/// <summary>
/// File names for batch export. Rules (our design, not Photoshop's naming):
///   1. characters that are invalid in Windows file names (&lt; &gt; : " / \ | ? * and control characters) become '_'
///   2. trailing dots and spaces are removed; an empty result becomes "artboard"
///   3. Windows device names (CON, PRN, AUX, NUL, COM1..9, LPT1..9) get a leading '_'
///   4. names are compared case-insensitively (NTFS); a repeated name gets "-2", "-3", ... before the extension
/// </summary>
public static class ExportNaming
{
    private static readonly HashSet<string> Reserved = new(StringComparer.OrdinalIgnoreCase)
    {
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
    };

    public const int MaxBaseLength = 100;

    public static string Sanitize(string? name)
    {
        var sb = new StringBuilder();
        foreach (char c in name ?? "")
            sb.Append(c < ' ' || "<>:\"/\\|?*".Contains(c) ? '_' : c);

        string text = sb.ToString().TrimEnd('.', ' ').TrimStart();
        if (text.Length > MaxBaseLength) text = text[..MaxBaseLength].TrimEnd('.', ' ');
        if (text.Length == 0) return "artboard";
        return Reserved.Contains(text) ? "_" + text : text;
    }

    /// <summary>Returns a unique file name and remembers it in <paramref name="taken"/> (use <c>StringComparer.OrdinalIgnoreCase</c>).</summary>
    public static string Unique(string? name, string extension, ISet<string> taken)
    {
        string ext = extension.StartsWith('.') ? extension : "." + extension;
        string baseName = Sanitize(name);
        string candidate = baseName + ext;
        for (int n = 2; !taken.Add(candidate); n++) candidate = $"{baseName}-{n}{ext}";
        return candidate;
    }
}

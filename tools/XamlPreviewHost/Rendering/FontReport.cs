namespace XamlPreviewHost.Rendering;

/// <summary>Verdicts of the font part of Preview Diagnostics. WPF-free: unit-tested on Linux.</summary>
internal static class FontReport
{
    private const string UserOnlyFacesNoteEnd = "the preview loads them from their files.";

    public static bool WidthDiffers(double width, double fallbackWidth) => Math.Abs(width - fallbackWidth) > 0.5;

    /// <summary>
    /// Whether WPF drew <paramref name="requested"/> itself, given the family names of the glyph typeface it resolved. Width alone
    /// cannot tell: Segoe UI normally IS the fallback, so it measures exactly like a missing font.
    /// </summary>
    public static bool Applied(string requested, double width, double fallbackWidth, IReadOnlyCollection<string> resolvedFamilies)
    {
        if (WidthDiffers(width, fallbackWidth)) return true;
        string family = requested.Substring(requested.IndexOf('#') + 1).Trim(); // "file:///…/Fonts/#X" → "X"
        return resolvedFamilies.Contains(family, StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>Status and text of the line listing per-user fonts that WPF's font list does not include.</summary>
    public static (string Status, string Value) UserOnlyFonts(IEnumerable<string> names)
    {
        var all = names.ToList();
        string more = all.Count > 12 ? " (+" + (all.Count - 12) + " more)" : "";
        return ("info", string.Join(", ", all.Take(12)) + more +
            " — the preview loads these from their files (a plain FontFamily name in the previewed XAML is rewritten to the font file). " +
            "Not covered: merged resource dictionaries, fonts set from code, and the render probe.");
    }

    public static string UserOnlyFacesNote(int faces)
        => faces + " per-user font face(s) are installed but not listed by WPF's Fonts.SystemFontFamilies; " + UserOnlyFacesNoteEnd;

    /// <summary>Status of a <c>listFonts</c> note.</summary>
    public static string NoteStatus(string note) => note.EndsWith(UserOnlyFacesNoteEnd, StringComparison.Ordinal) ? "info" : "warn";
}

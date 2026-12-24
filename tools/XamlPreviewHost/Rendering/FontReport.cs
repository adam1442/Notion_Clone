namespace XamlPreviewHost.Rendering;

/// <summary>Verdicts of the font part of Preview Diagnostics. WPF-free: unit-tested on Linux.</summary>
internal static class FontReport
{
    /// <summary>Whether WPF drew <paramref name="requested"/> itself, given the family names of the glyph typeface it resolved.</summary>
    public static bool Applied(string requested, double width, double fallbackWidth, IReadOnlyCollection<string> resolvedFamilies)
        => Math.Abs(width - fallbackWidth) > 0.5;

    /// <summary>Status and text of the line listing per-user fonts that WPF's font list does not include.</summary>
    public static (string Status, string Value) UserOnlyFonts(IEnumerable<string> names)
        => ("warn", string.Join(", ", names.Take(12)));

    public static string UserOnlyFacesNote(int faces)
        => faces + " per-user font face(s) are installed but not listed by WPF's Fonts.SystemFontFamilies; the preview loads them from their files.";

    /// <summary>Status of a <c>listFonts</c> note.</summary>
    public static string NoteStatus(string note) => "warn";
}

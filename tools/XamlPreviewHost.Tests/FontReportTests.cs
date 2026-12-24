using XamlPreviewHost.Rendering;
using Xunit;

namespace XamlPreviewHost.Tests;

public class FontReportTests
{
    private static readonly string[] SegoeUi = { "Segoe UI" };

    [Fact]
    public void Font_that_is_the_fallback_counts_as_applied()
        => Assert.True(FontReport.Applied("Segoe UI", 500, 500, SegoeUi));

    [Fact]
    public void Family_name_match_ignores_case_spaces_and_a_file_uri()
    {
        Assert.True(FontReport.Applied(" segoe ui ", 500, 500, SegoeUi));
        Assert.True(FontReport.Applied("file:///C:/app/Fonts/#Segoe UI", 500, 500, SegoeUi));
    }

    [Fact]
    public void Missing_font_drawn_with_the_fallback_is_not_applied()
        => Assert.False(FontReport.Applied("Nope Sans", 500, 500, SegoeUi));

    [Fact]
    public void Missing_first_entry_of_a_fallback_list_is_not_applied()
        => Assert.False(FontReport.Applied("Nope Sans, Segoe UI", 500, 500, SegoeUi));

    [Fact]
    public void Different_width_is_applied_even_without_a_glyph_typeface()
        => Assert.True(FontReport.Applied("Consolas", 620, 500, Array.Empty<string>()));

    [Fact]
    public void Per_user_fonts_are_info_because_the_preview_compensates()
    {
        var (status, value) = FontReport.UserOnlyFonts(new[] { "Vazirmatn", "Fira Code" });
        Assert.Equal("info", status);
        Assert.StartsWith("Vazirmatn, Fira Code", value);
        Assert.Contains("the preview loads", value);
    }

    [Fact]
    public void Long_per_user_list_says_how_many_are_left_out()
        => Assert.Contains("(+3 more)", FontReport.UserOnlyFonts(Enumerable.Range(1, 15).Select(i => "F" + i)).Value);

    [Fact]
    public void Only_the_per_user_note_is_info()
    {
        Assert.Equal("info", FontReport.NoteStatus(FontReport.UserOnlyFacesNote(2)));
        Assert.Equal("warn", FontReport.NoteStatus("Fonts.SystemFontFamilies failed: boom"));
    }
}

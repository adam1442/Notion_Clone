using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace XamlPreviewHost.Rendering;

/// <summary>
/// Grid shorthand (<c>ColumnDefinitions="Auto, *, 2*"</c>, WPF of .NET 10). C# port of the editor's <c>parseGridLengthList</c>
/// (src/features/xaml/service/gridLength.ts), which mirrors dotnet/wpf's ColumnDefinitionCollectionConverter: tokens are separated by a
/// comma and/or whitespace, every token is a GridLength (<c>Auto</c>, <c>*</c>, <c>N*</c>, <c>N</c>, <c>Npx|in|cm|pt</c>, case-insensitive,
/// non-negative). Empty entries (<c>*,,*</c>, leading/trailing comma) are errors. WPF-free: unit-tested on Linux.
/// </summary>
internal static class GridLengths
{
    private const string Num = @"\+?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?";
    private static readonly Regex StarRe = new("^(" + Num + @")?\*$", RegexOptions.CultureInvariant);
    private static readonly Regex AbsRe = new("^(" + Num + ")(px|in|cm|pt)?$", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    private static readonly Regex TokenRe = new(@"([^,\s]+)|(,)", RegexOptions.CultureInvariant);

    public readonly record struct Token(string Text, string Kind, double Value, int Start, int End)
    {
        /// <summary>Text for Width/Height: <c>auto</c> → <c>Auto</c>, <c>1*</c> → <c>*</c>, everything else as written.</summary>
        public string Normalized => Kind == "auto" ? "Auto" : Kind == "star" && Value == 1 ? "*" : Text;
    }

    public static string? ParseToken(string text, out string kind, out double value)
    {
        kind = "";
        value = 0;
        if (text.Equals("auto", StringComparison.OrdinalIgnoreCase))
        {
            kind = "auto";
            value = 1;
            return null;
        }
        var m = StarRe.Match(text);
        if (m.Success)
        {
            value = m.Groups[1].Success ? double.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : 1;
            if (double.IsInfinity(value) || double.IsNaN(value)) return "'" + text + "' is not a finite number.";
            kind = "star";
            return null;
        }
        m = AbsRe.Match(text);
        if (m.Success)
        {
            value = double.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture);
            if (double.IsInfinity(value) || double.IsNaN(value)) return "'" + text + "' is not a finite number.";
            kind = "pixel";
            return null;
        }
        if (text.StartsWith('-')) return "'" + text + "': a grid length cannot be negative.";
        return "'" + text + "' is not a valid grid length. Use Auto, *, 2* or a number (optionally with px, in, cm or pt).";
    }

    public static bool TryParseList(string s, out List<Token> tokens, out string? error)
    {
        tokens = new List<Token>();
        error = null;
        bool sawToken = false;
        int lastComma = -1;
        foreach (Match m in TokenRe.Matches(s))
        {
            if (m.Groups[2].Success)
            {
                if (!sawToken)
                {
                    error = "Empty entry: two separators in a row or a leading comma.";
                    return false;
                }
                sawToken = false;
                lastComma = m.Index;
                continue;
            }
            string text = m.Groups[1].Value;
            string? err = ParseToken(text, out var kind, out var value);
            if (err != null)
            {
                error = err;
                return false;
            }
            tokens.Add(new Token(text, kind, value, m.Index, m.Index + text.Length));
            sawToken = true;
        }
        if (lastComma >= 0 && !sawToken)
        {
            error = "Trailing comma: the last entry is empty.";
            return false;
        }
        return true;
    }
}

/// <summary>
/// Polyfill for WPF &lt; 10: rewrites <c>&lt;Grid ColumnDefinitions="…" RowDefinitions="…"&gt;</c> into the expanded property-element form
/// as ordinary <see cref="Edit"/>s of the preprocessor, so the source map stays valid (every generated character maps back to the
/// removed attribute via <see cref="Edit.MapTo"/>). Recoverable problems become warnings, never hard errors.
/// </summary>
internal static class GridShorthand
{
    public const string AxisRow = "Row";
    public const string AxisColumn = "Column";

    /// <summary>Edits for one Grid start tag; empty when the element has no shorthand attribute.</summary>
    public static List<Edit> Plan(string src, XNode grid, List<string> warnings, out bool expanded)
    {
        var edits = new List<Edit>();
        expanded = false;
        var rowA = grid.Attr("RowDefinitions");
        var colA = grid.Attr("ColumnDefinitions");
        if (rowA == null && colA == null) return edits;

        var content = new StringBuilder();
        int mapTo = Math.Min(rowA?.NameStart ?? int.MaxValue, colA?.NameStart ?? int.MaxValue);
        string childPrefix = grid.Prefix.Length > 0 ? grid.Prefix + ":" : "";

        foreach (var (axis, a) in new[] { (AxisRow, rowA), (AxisColumn, colA) })
        {
            if (a == null) continue;
            if (!a.HasValue) continue; // malformed: let the real parser report it
            string value = XmlText.Decode(a.Value);
            string prop = grid.Name + "." + axis + "Definitions";

            edits.Add(RemoveAttribute(src, grid, a));

            if (value.TrimStart().StartsWith('{'))
            {
                warnings.Add(axis + "Definitions=\"" + value + "\": a markup extension cannot be expanded for WPF 8/9; the attribute was ignored in the preview.");
                continue;
            }
            if (grid.Children.Any(c => c.Name == prop))
            {
                warnings.Add("<" + grid.Name + "> has both " + axis + "Definitions=\"…\" and <" + prop + ">: WPF reports a duplicate property; the property element was kept and the attribute ignored.");
                continue;
            }
            if (!GridLengths.TryParseList(value, out var tokens, out var err))
            {
                warnings.Add(axis + "Definitions=\"" + value + "\" is invalid (" + err + ") and was ignored in the preview.");
                continue;
            }
            if (tokens.Count == 0) continue;

            string item = childPrefix + axis + "Definition";
            string dim = axis == AxisRow ? "Height" : "Width";
            content.Append('<').Append(prop).Append('>');
            foreach (var t in tokens)
                content.Append('<').Append(item).Append(' ').Append(dim).Append("=\"").Append(t.Normalized).Append("\"/>");
            content.Append("</").Append(prop).Append('>');
        }

        if (edits.Count == 0) return edits;
        expanded = true;
        if (content.Length == 0) return edits;

        if (grid.SelfClosing)
        {
            int e = grid.TagEnd;
            if (e - 2 >= 0 && e <= src.Length && src[e - 2] == '/' && src[e - 1] == '>')
                edits.Add(new Edit(e - 2, 2, ">" + content + "</" + grid.Name + ">", mapTo));
            else warnings.Add("<" + grid.Name + ">: could not locate '/>' to expand the grid shorthand.");
        }
        else
        {
            int e = grid.TagEnd;
            if (e >= 1 && e <= src.Length && src[e - 1] == '>') edits.Add(new Edit(e, 0, content.ToString(), mapTo));
            else warnings.Add("<" + grid.Name + ">: could not locate the end of the start tag to expand the grid shorthand.");
        }
        return edits;
    }

    private static Edit RemoveAttribute(string src, XNode grid, XAttr a)
    {
        int s = a.NameStart;
        while (s > grid.NameEnd && char.IsWhiteSpace(src[s - 1])) s--;
        return new Edit(s, a.AttrEnd - s, "");
    }
}

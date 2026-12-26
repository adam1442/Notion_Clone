using System.Text.RegularExpressions;

namespace XamlPreviewHost.Rendering;

/// <summary>
/// Recognises references to another machine (<c>\\server\share</c>, <c>//server/share</c>, <c>file://server</c>). Merely asking
/// whether such a file exists opens an SMB connection (and sends the user's credentials), so this is pure string work.
/// </summary>
internal static class UncPath
{
    private static readonly Regex Embedded = new(@"(?:^|[=\s'""])((?:file:)?[\\/]{2}[^\\/\s,}'""][^\s,}'""]*)", RegexOptions.IgnoreCase);

    private static bool Slash(char c) => c is '\\' or '/';

    private static bool Drive(string s, int at) => s.Length > at + 1 && char.IsAsciiLetter(s[at]) && s[at + 1] is ':' or '|';

    private static string Clean(string value)
    {
        string v = value.Trim();
        if (v.StartsWith("<![CDATA[", StringComparison.Ordinal) && v.EndsWith("]]>", StringComparison.Ordinal)) v = v.Substring(9, v.Length - 12).Trim();
        return v.StartsWith("{}", StringComparison.Ordinal) ? v.Substring(2).Trim() : v;
    }

    public static bool IsUnc(string? value)
    {
        if (value == null) return false;
        string v = Clean(value);
        if (v.StartsWith("file:", StringComparison.OrdinalIgnoreCase))
        {
            string rest = Uri.UnescapeDataString(v.Substring(5));
            int n = 0;
            while (n < rest.Length && Slash(rest[n])) n++;
            // file:C:\ , file:///C:/ and file://localhost/ are local; file://server and file:////server are not.
            if (n == 2) return n < rest.Length && !Drive(rest, n) && !rest.Substring(n).StartsWith("localhost/", StringComparison.OrdinalIgnoreCase);
            return n >= 4;
        }
        if (v.StartsWith(@"\??\", StringComparison.Ordinal)) return !Drive(v, 4);
        // "// a comment" is text, not a server name
        if (v.Length < 3 || !Slash(v[0]) || !Slash(v[1]) || char.IsWhiteSpace(v[2])) return false;
        // \\?\C:\long\path and \\.\C:\ stay on this machine
        return !(v[2] is '?' or '.' && v.Length > 3 && Slash(v[3]) && Drive(v, 4));
    }

    /// <summary>UNC references inside a markup extension (<c>{Binding FallbackValue=\\server\a.png}</c>).</summary>
    public static IEnumerable<string> FindIn(string value)
    {
        string v = Clean(value);
        if (!v.StartsWith('{')) return IsUnc(value) ? new[] { v } : Array.Empty<string>();
        return Embedded.Matches(v).Select(m => m.Groups[1].Value).Where(IsUnc);
    }

    /// <summary><c>\\server\share</c> in lower case; null when it cannot be told safely (including any "..").</summary>
    public static string? ShareOf(string? path)
    {
        if (!IsUnc(path)) return null;
        string v = Clean(path!);
        if (v.StartsWith("file:", StringComparison.OrdinalIgnoreCase)) v = Uri.UnescapeDataString(v.Substring(5));
        var parts = v.Replace('/', '\\').Split('\\', StringSplitOptions.RemoveEmptyEntries).ToList();
        if (parts.Count > 2 && parts[0] == "?" && parts[1].Equals("UNC", StringComparison.OrdinalIgnoreCase)) parts.RemoveRange(0, 2);
        if (parts.Count < 2 || parts.Any(p => p is ".." or "?" or "??" or ".")) return null;
        return (@"\\" + parts[0] + @"\" + parts[1]).ToLowerInvariant();
    }
}

using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Markup;
using System.Xml;

namespace XamlPreviewHost.Rendering;

internal sealed class LoadError
{
    public string Message = "";
    public int? Line;
    public int? Col;
    public string Kind = "parse";
    public string? ExceptionType;
    public string? Detail;
}

internal sealed class LoadOutcome
{
    public object? Root;
    public PreprocessResult Pre = null!;
    public LineIndex OrigIndex = null!;
    public LoadError? Error;
}

/// <summary>
/// preprocess -> XamlReader.Load -> map errors back to the original text.
/// Recovers from two classes of failures by re-running the preprocessor:
///  * "Cannot find resource named 'K'": K becomes a dynamic reference (a missing resource is a warning, not a crash)
///  * a failure that mentions Uid: Uid injection is switched off for this document
/// </summary>
internal static class XamlLoader
{
    private static readonly Regex MissingRes = new(@"Cannot find resource named '([^']+)'", RegexOptions.CultureInvariant);
    private static readonly Regex LinePos = new(@"\s*Line number '\d+' and line position '\d+'\.?", RegexOptions.CultureInvariant);
    private const int MaxAttempts = 24;
    private const int MaxIgnoredProperties = 8;

    public static LoadOutcome Load(
        string text,
        PreprocessOptions o,
        TypeResolver tr,
        PathResolver paths,
        Uri? baseUri,
        Action<PreprocessResult>? beforeParse,
        List<string> warnings,
        bool restrictive)
    {
        var origIndex = new LineIndex(text);
        o.Sandbox = restrictive;
        PreprocessResult pre = null!;
        var blanked = new HashSet<int>();
        for (int attempt = 0; attempt < MaxAttempts; attempt++)
        {
            pre = XamlPreprocessor.Run(text, o, tr, paths);
            bool added = false;
            foreach (var k in pre.RemovedKeys)
                if (o.ForceDynamic.Add(k)) added = true;
            if (added) pre = XamlPreprocessor.Run(text, o, tr, paths);

            beforeParse?.Invoke(pre);
            try
            {
                object root = Parse(pre.Text, baseUri);
                warnings.AddRange(pre.Warnings);
                return new LoadOutcome { Root = root, Pre = pre, OrigIndex = origIndex };
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                string all = AllMessages(ex);
                var m = MissingRes.Match(all);
                if (m.Success && o.ForceDynamic.Add(m.Groups[1].Value))
                {
                    warnings.Add("Resource '" + m.Groups[1].Value + "' was not found; it is resolved dynamically (nothing is applied).");
                    continue;
                }
                if (o.AssignUids && all.Contains("Uid", StringComparison.Ordinal))
                {
                    o.AssignUids = false;
                    warnings.Add("Uid injection was disabled for this document (the parser rejected it); element mapping is unavailable.");
                    continue;
                }
                if (blanked.Count < MaxIgnoredProperties && TryIgnoreOffendingProperty(ex, pre, ref text, blanked, warnings)) continue;
                warnings.AddRange(pre.Warnings);
                return new LoadOutcome { Pre = pre, OrigIndex = origIndex, Error = Map(ex, pre, origIndex) };
            }
        }
        warnings.AddRange(pre.Warnings);
        return new LoadOutcome
        {
            Pre = pre,
            OrigIndex = origIndex,
            Error = new LoadError { Kind = "parse", Message = "Too many automatic recovery attempts." },
        };
    }

    private static readonly Regex AttrRx = new(@"(?<=\s)([A-Za-z_][\w.\-]*(?::[A-Za-z_][\w.\-]*)?)\s*=\s*(""[^""]*""|'[^']*')", RegexOptions.CultureInvariant);
    private static readonly Regex QuotedName = new(@"'([A-Za-z_][\w.:]*)'", RegexOptions.CultureInvariant);
    private static readonly HashSet<string> Protected = new(StringComparer.Ordinal)
    {
        "x:Class", "x:Name", "Name", "x:Key", "x:Uid", "x:Subclass", "x:ClassModifier", "x:FieldModifier", "mc:Ignorable", "x:Shared", "x:TypeArguments",
    };

    /// <summary>
    /// Last-resort recovery: a property that fails to apply (bad value, unknown member, converter exception, missing
    /// attached-property owner ...) must not blank the whole preview of an otherwise valid page. The offending attribute is
    /// overwritten with spaces IN THE ORIGINAL TEXT (same length, line breaks kept, so every position map stays valid), a
    /// warning explains what was ignored, and the load is retried. At most <see cref="MaxIgnoredProperties"/> per document;
    /// malformed XML and failures that cannot be tied to an attribute are still reported as errors.
    /// </summary>
    private static bool TryIgnoreOffendingProperty(Exception ex, PreprocessResult pre, ref string text, HashSet<int> blanked, List<string> warnings)
    {
        int line = 0, col = 0;
        for (var e = ex; e != null && line <= 0; e = e.InnerException)
        {
            if (e is XmlException) return false;
            if (e is XamlParseException xp) { line = xp.LineNumber; col = xp.LinePosition; }
            else if (e is System.Xaml.XamlException xe) { line = xe.LineNumber; col = xe.LinePosition; }
        }
        if (line <= 0 || text.Length == 0) return false;
        int orig = Math.Clamp(pre.Map.ToOriginal(new LineIndex(pre.Text).ToOffset(line, col)), 0, text.Length - 1);
        int start = text.LastIndexOf('<', orig);
        if (start < 0 || start + 1 >= text.Length || text[start + 1] is '/' or '!' or '?') return false;
        int end = TagEnd(text, start);
        if (end < 0) return false;

        var named = new HashSet<string>(StringComparer.Ordinal);
        foreach (Match q in QuotedName.Matches(AllMessages(ex))) named.Add(q.Groups[1].Value);

        Match? best = null;
        int bestScore = 0;
        foreach (Match m in AttrRx.Matches(text.Substring(start, end - start + 1)))
        {
            string an = m.Groups[1].Value;
            int abs = start + m.Index;
            if (an.StartsWith("xmlns", StringComparison.Ordinal) || Protected.Contains(an) || blanked.Contains(abs)) continue;
            int cut = an.LastIndexOfAny(new[] { '.', ':' });
            string local = cut >= 0 ? an.Substring(cut + 1) : an;
            int score = 0;
            if (orig >= abs && orig <= abs + m.Length) score += 10;
            if (named.Contains(an) || named.Contains(local)) score += 6;
            if (m.Groups[2].Value.Contains('{')) score += 1;
            if (score > bestScore) { best = m; bestScore = score; }
        }
        if (best == null) return false;

        int absStart = start + best.Index;
        var sb = new StringBuilder(text);
        for (int i = absStart; i < absStart + best.Length; i++)
            if (sb[i] != '\r' && sb[i] != '\n') sb[i] = ' ';
        text = sb.ToString();
        blanked.Add(absStart);
        warnings.Add("Property '" + best.Groups[1].Value + "' was ignored in the preview because it could not be applied: " + Describe(ex));
        return true;
    }

    private static int TagEnd(string s, int start)
    {
        char quote = '\0';
        for (int i = start + 1; i < s.Length; i++)
        {
            char c = s[i];
            if (quote != '\0')
            {
                if (c == quote) quote = '\0';
                continue;
            }
            if (c == '"' || c == '\'') quote = c;
            else if (c == '>') return i;
        }
        return -1;
    }

    private static object Parse(string processed, Uri? baseUri)
    {
        using var ms = new MemoryStream(new UTF8Encoding(false).GetBytes(processed));
        var pc = new ParserContext();
        if (baseUri != null) pc.BaseUri = baseUri;
        // NOTE: XamlReader's "restrictive" mode is an allow-list (DependencyObject types in System.Windows.* only) and rejects
        // Style/Setter/Binding/x:Static, so it is unusable for previews. Untrusted workspaces are protected by the
        // preprocessor's deny-list instead (PreprocessOptions.Sandbox).
        return XamlReader.Load(ms, pc);
    }

    private static string AllMessages(Exception ex)
    {
        var sb = new StringBuilder();
        for (var e = ex; e != null; e = e.InnerException) sb.Append(e.Message).Append('\n');
        return sb.ToString();
    }

    private static LoadError Map(Exception ex, PreprocessResult pre, LineIndex origIndex)
    {
        var err = new LoadError { Message = Describe(ex), Kind = Classify(ex), ExceptionType = Leaf(ex).GetType().FullName, Detail = Chain(ex) };
        for (var e = ex; e != null; e = e.InnerException)
        {
            int line = 0, col = 0;
            if (e is XamlParseException xp) { line = xp.LineNumber; col = xp.LinePosition; }
            else if (e is System.Xaml.XamlException xe) { line = xe.LineNumber; col = xe.LinePosition; }
            else if (e is XmlException xm) { line = xm.LineNumber; col = xm.LinePosition; }
            if (line > 0)
            {
                int procOffset = new LineIndex(pre.Text).ToOffset(line, col);
                int orig = pre.Map.ToOriginal(procOffset);
                var (ol, oc) = origIndex.ToLineCol(orig);
                err.Line = ol;
                err.Col = oc;
                break;
            }
        }
        return err;
    }

    private static Exception Leaf(Exception ex)
    {
        var leaf = ex;
        while (leaf.InnerException != null) leaf = leaf.InnerException;
        return leaf;
    }

    /// <summary>"Type: message ← Type: message …" — the original exceptions, verbatim (WP-C: never replaced by a generic text).</summary>
    public static string Chain(Exception ex)
    {
        var sb = new StringBuilder();
        for (var e = ex; e != null; e = e.InnerException)
        {
            if (sb.Length > 0) sb.Append(" \u2190 ");
            sb.Append(e.GetType().FullName).Append(": ").Append(e.Message.Trim());
        }
        return sb.ToString();
    }

    private static readonly Regex FontLike = new(@"\b(font|typeface|glyph)", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);

    private static string Clean(string s) => LinePos.Replace(s, "").Trim();

    private static string Describe(Exception ex)
    {
        string outer = Clean(ex.Message);
        var leaf = ex;
        while (leaf.InnerException != null) leaf = leaf.InnerException;
        if (ReferenceEquals(leaf, ex)) return outer;
        string inner = Clean(leaf.Message);
        if (outer.Contains("threw an exception", StringComparison.Ordinal) || outer == inner) return inner;
        return outer + " — " + inner;
    }

    private static string Classify(Exception ex)
    {
        string all = AllMessages(ex);
        for (var e = ex; e != null; e = e.InnerException)
            if (e is XmlException) return "xml";
        if (all.Contains("unknown type", StringComparison.OrdinalIgnoreCase) || all.Contains("Cannot create unknown", StringComparison.Ordinal)) return "type";
        if (all.Contains("resource named", StringComparison.OrdinalIgnoreCase)) return "resource";
        if (!all.Contains("assembly", StringComparison.OrdinalIgnoreCase) && FontLike.IsMatch(all)) return "font";
        if (all.Contains("assembly", StringComparison.OrdinalIgnoreCase)) return "assembly";
        for (var e = ex; e != null; e = e.InnerException)
            if (e is IOException or UnauthorizedAccessException) return "io";
        return "parse";
    }
}

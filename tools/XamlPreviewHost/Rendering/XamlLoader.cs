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
    private const int MaxAttempts = 12;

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
        var err = new LoadError { Message = Describe(ex), Kind = Classify(ex) };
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
        if (all.Contains("assembly", StringComparison.OrdinalIgnoreCase)) return "assembly";
        return "parse";
    }
}

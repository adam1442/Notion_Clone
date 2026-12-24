// WPF-free (linked into tools/XamlPreviewHost.Tests). Re-targets the styles of source-only custom controls in Themes/Generic.xaml
// to their framework base class, so XamlReader can parse them without the project assembly.
using System.Text.RegularExpressions;

namespace XamlPreviewHost.Rendering;

internal static class ThemeRewriter
{
    public const string KeyPrefix = "kk-src:";
    private const string Presentation = "http://schemas.microsoft.com/winfx/2006/xaml/presentation";
    private const string Xaml = "http://schemas.microsoft.com/winfx/2006/xaml";

    private static readonly Regex TypeRef = new(@"\{\s*(?:\w+:)?Type\s+(?:TypeName\s*=\s*)?(\w+):(\w+)\s*\}", RegexOptions.CultureInvariant);
    private static readonly Regex BareRef = new(@"^\s*(\w+):(\w+)\s*$", RegexOptions.CultureInvariant);
    private static readonly Regex BasedOn = new(@"^\{\s*StaticResource\s+(?:ResourceKey\s*=\s*)?\{\s*(?:\w+:)?Type\s+(\w+):(\w+)\s*\}\s*\}$", RegexOptions.CultureInvariant);
    private static readonly Regex TemplateBinding = new(@"^\{\s*TemplateBinding\s+(?:Property\s*=\s*)?([\w.:]+)", RegexOptions.CultureInvariant);

    /// <summary>A source control referenced in the dictionary: its resource key and framework base class.</summary>
    public sealed record Target(string TypeName, string Base);

    /// <param name="resolve">(clr-namespace uri, name) → the source control, or null for any other type.</param>
    /// <param name="hasProperty">(framework base name, property name) → the base class has it.</param>
    public static string Rewrite(string text, Func<string, string, Target?> resolve, Func<string, string, bool> hasProperty, ICollection<string>? dropped = null)
    {
        var edits = new List<Edit>();
        foreach (var root in XmlScanner.Scan(text)) Walk(root, null, edits, resolve, hasProperty, dropped);
        return edits.Count == 0 ? text : EditMap.Apply(text, edits, new List<string>(), out _);
    }

    private static string? Lookup(XNode? n, string prefix)
    {
        string name = prefix.Length == 0 ? "xmlns" : "xmlns:" + prefix;
        for (; n != null; n = n.Parent)
            if (n.Attr(name) is { } a) return XmlText.Decode(a.Value);
        return null;
    }

    private static Target? Resolve(XNode n, Match m, Func<string, string, Target?> resolve) =>
        Lookup(n, m.Groups[1].Value) is { } uri ? resolve(uri, m.Groups[2].Value) : null;

    /// <param name="owner">Base class of the source control whose Style we are inside, or null.</param>
    private static void Walk(XNode n, string? owner, List<Edit> edits, Func<string, string, Target?> resolve, Func<string, string, bool> has, ICollection<string>? dropped)
    {
        bool isStyle = n.Local == "Style";
        Target? own = null;
        if (n.Attr("TargetType") is { HasValue: true } tt)
        {
            string v = XmlText.Decode(tt.Value);
            var m = TypeRef.Match(v);
            if (!m.Success) m = BareRef.Match(v);
            if (m.Success) own = Resolve(n, m, resolve);
            if (isStyle) owner = own?.Base; // a nested style has its own target
        }

        if (owner != null)
        {
            string? property = n.Local switch
            {
                "Setter" when n.Attr("TargetName") == null => Value(n, "Property"),
                "Trigger" => Value(n, "SourceName") == null ? Value(n, "Property") : null,
                "MultiTrigger" => Descendants(n).Where(c => c.Local == "Condition" && c.Attr("SourceName") == null)
                    .Select(c => Value(c, "Property")).FirstOrDefault(p => p != null && !Known(p, owner, has)),
                _ => null,
            };
            if (property != null && !Known(property, owner, has))
            {
                dropped?.Add(property);
                edits.Add(new Edit(n.TagStart, n.ElementEnd - n.TagStart, ""));
                return;
            }
        }

        string inject = "";
        foreach (var a in n.Attrs)
        {
            if (!a.HasValue || a.Name.StartsWith("xmlns", StringComparison.Ordinal)) continue;
            string v = XmlText.Decode(a.Value);
            string nv = v;
            var tb = owner == null ? null : TemplateBinding.Match(v);
            if (tb is { Success: true } && !Known(tb.Groups[1].Value, owner!, has))
            {
                dropped?.Add(tb.Groups[1].Value);
                edits.Add(new Edit(a.NameStart, a.AttrEnd - a.NameStart, ""));
                continue;
            }
            var based = BasedOn.Match(v);
            if (based.Success && Resolve(n, based, resolve) is { } parent)
                nv = "{StaticResource " + KeyPrefix + parent.TypeName + "}";
            else
            {
                var bare = a.Name == "TargetType" ? BareRef.Match(v) : Match.Empty;
                if (bare.Success && Resolve(n, bare, resolve) is { } direct) nv = "{x:Type kkw:" + direct.Base + "}";
                else nv = TypeRef.Replace(v, m => Resolve(n, m, resolve) is { } t ? "{x:Type kkw:" + t.Base + "}" : m.Value);
            }
            if (nv == v) continue;
            edits.Add(new Edit(a.ValueStart, a.ValueEnd - a.ValueStart, XmlText.Encode(nv)));
            if (nv.Contains("kkw:", StringComparison.Ordinal) && inject.Length == 0)
                inject = " xmlns:kkw=\"" + Presentation + "\"" + (Lookup(n, "x") == null ? " xmlns:x=\"" + Xaml + "\"" : "");
        }

        if (isStyle && own != null && !n.Attrs.Any(a => a.Name.EndsWith(":Key", StringComparison.Ordinal)))
            inject += " xmlns:kkx=\"" + Xaml + "\" kkx:Key=\"" + KeyPrefix + own.TypeName + "\"";
        if (inject.Length > 0) edits.Add(new Edit(n.NameEnd, 0, inject));

        foreach (var c in n.Children) Walk(c, owner, edits, resolve, has, dropped);
    }

    private static string? Value(XNode n, string name) => n.Attr(name) is { HasValue: true } a ? XmlText.Decode(a.Value).Trim() : null;

    private static IEnumerable<XNode> Descendants(XNode n) => n.Children.SelectMany(c => Descendants(c).Prepend(c));

    // attached / qualified properties are left to the parser
    private static bool Known(string property, string owner, Func<string, string, bool> has) =>
        property.Contains('.') || property.Contains(':') || has(owner, property);
}

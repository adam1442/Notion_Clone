using XamlPreviewHost.Util;
using System.Globalization;
using System.Text.RegularExpressions;

namespace XamlPreviewHost.Rendering;

internal sealed partial class XamlPreprocessor
{
    private static readonly Regex StaticRes = new(
        @"\{\s*StaticResource\s+(?:ResourceKey\s*=\s*)?([^\s,}]+)\s*\}", RegexOptions.CultureInvariant);
    private static readonly Regex MarkupPrefix = new(@"\{\s*(\w+):\w", RegexOptions.CultureInvariant);
    private static readonly Regex StaticTypePrefix = new(@"\b(?:Static|Type)\s+(\w+):", RegexOptions.CultureInvariant);
    private static readonly Regex TypeAttrPrefix = new(@"^\s*(?:\{\s*(?:\w+:)?Type\s+)?(\w+):\w", RegexOptions.CultureInvariant);
    private static readonly Regex DesignInstanceRx = new(
        @"\{\s*\w+:DesignInstance\s+(?:Type\s*=\s*)?(?:\{\s*\w+:Type\s+)?(\w+):(\w+)", RegexOptions.CultureInvariant);
    private static readonly Regex DesignDataRx = new(@"^\{\s*\w+:(SampleData|DesignInstance|DesignData)", RegexOptions.CultureInvariant);

    private static readonly HashSet<string> Promotable = new(StringComparer.Ordinal)
    {
        "Text", "Content", "ItemsSource", "Width", "Height", "DataContext",
    };

    /// <summary>Handles every attribute of an element-type node. Returns the user's own Uid/x:Uid value, if any.</summary>
    private string? ProcessAttrs(XNode n, NsScope scope, Type? type, bool placeholder, HashSet<string> kept, SourceTypeInfo? source)
    {
        string? userUid = null;
        bool isRoot = n.Parent == null;
        foreach (var a in n.Attrs)
        {
            if (a.Name == "xmlns" || a.Name.StartsWith("xmlns:", StringComparison.Ordinal))
            {
                RewriteXmlns(a);
                continue;
            }

            SplitName(a.Name, out var ap, out var al);
            string? auri = ap.Length == 0 ? null : scope.Lookup(ap);

            if ((ap.Length == 0 && al == "Uid") || (auri == TypeResolver.XamlNs && al == "Uid"))
            {
                userUid = XmlText.Decode(a.Value);
                kept.Add("Uid");
                continue;
            }

            if (auri == TypeResolver.XamlNs)
            {
                if (al is "Class" or "Subclass" or "ClassModifier" or "FieldModifier") RemoveAttr(a);
                else if (placeholder && al != "Name") RemoveAttr(a);
                else if (al == "Name") kept.Add("Name");
                continue;
            }
            if (ap == "xml" && al == "base" && paths.IsBlocked(XmlText.Decode(a.Value)))
            {
                RemoveAttr(a);
                Warn("xml:base on a network share was removed: network access is disabled.");
                continue;
            }
            if (auri == TypeResolver.McNs || ap == "xml") continue;
            if (ap.Length > 0 && (auri == null || !tr.IsKnownNamespace(auri)))
            {
                RemoveAttr(a);
                Warn("Attribute '" + a.Name + "' uses an unresolved namespace and was removed.");
                continue;
            }
            if (auri == TypeResolver.BlendNs)
            {
                HandleDesign(n, a, al, isRoot, scope);
                continue;
            }

            if (placeholder)
            {
                if (ap.Length == 0 && PlaceholderKeep.Contains(a.Name))
                {
                    kept.Add(a.Name);
                    ApplyValueRules(n, a, al, scope);
                }
                else RemoveAttr(a);
                continue;
            }

            if ((ap.Length == 0 || auri == TypeResolver.PresentationNs) && IsEventAttr(type, scope, auri, al))
            {
                RemoveAttr(a);
                continue;
            }
            if (source != null && ap.Length == 0 && type != null && !al.Contains('.') && !HasSettableProperty(type, al))
            {
                RemoveAttr(a);
                Warn("'" + al + "' of " + source.SimpleName + " is defined in project code and is not applied in a source preview.");
                continue;
            }
            ApplyValueRules(n, a, al, scope);
        }
        return userUid;
    }

    private bool IsEventAttr(Type? type, NsScope scope, string? auri, string al)
    {
        Type? owner = null;
        int dot = al.IndexOf('.');
        if (dot > 0)
        {
            string? ownerUri = auri ?? scope.Lookup("");
            owner = ownerUri == null ? null : tr.Resolve(ownerUri, al.Substring(0, dot));
        }
        return EventDetector.IsEvent(type, owner, al);
    }

    private void RemoveAttr(XAttr a) => edits.Add(new Edit(a.NameStart, a.AttrEnd - a.NameStart, ""));

    private void RewriteXmlns(XAttr a)
    {
        if (!a.HasValue) return;
        string v = XmlText.Decode(a.Value);
        if (!TypeResolver.ParseClr(v, out var ns, out var asm) || asm != null || ns.Length == 0) return;
        string? name = tr.FindAssemblyForClrNamespace(ns);
        if (name == null) return;
        string nv = v.TrimEnd(';') + ";assembly=" + name;
        edits.Add(new Edit(a.ValueStart, a.ValueEnd - a.ValueStart, XmlText.Encode(nv)));
    }

    private void HandleDesign(XNode n, XAttr a, string al, bool isRoot, NsScope scope)
    {
        string v = XmlText.Decode(a.Value);
        if (paths.IsBlocked(v)) return; // never promoted
        if (isRoot)
        {
            if (al == "DesignWidth" && TryDouble(v, out var dw)) res.DesignWidth = dw;
            else if (al == "DesignHeight" && TryDouble(v, out var dh)) res.DesignHeight = dh;
            else if (al == "DataContext")
            {
                var m = DesignInstanceRx.Match(v);
                if (m.Success)
                {
                    string? u = scope.Lookup(m.Groups[1].Value);
                    if (u != null) res.DesignInstance = (u, m.Groups[2].Value);
                }
            }
        }
        if (!o.PromoteDesign || !Promotable.Contains(al) || n.Attr(al) != null) return;
        if (al == "DataContext")
        {
            if (v.Contains('{')) return; // only plain values are promoted
        }
        else if (DesignDataRx.IsMatch(v)) return; // {d:SampleData}, {d:DesignInstance} cannot be evaluated by XamlReader
        edits.Add(new Edit(a.NameStart, a.NameEnd - a.NameStart, al));
    }

    private static bool TryDouble(string v, out double d) =>
        double.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, out d) && !double.IsNaN(d) && !double.IsInfinity(d);

    private void ApplyValueRules(XNode n, XAttr a, string al, NsScope scope)
    {
        if (!a.HasValue) return;
        string v = XmlText.Decode(a.Value);
        string nv = v;

        // WPF's converters would open these themselves (SMB), whatever the resolver says.
        if (paths.IsBlocked(v) && (al is "Source" or "UriSource" or "ImageSource" or "Icon" or "Cursor" or "Value" || v.TrimStart().StartsWith('{') || PathResolver.LooksLikeResource(v)) && !al.EndsWith("FontFamily", StringComparison.Ordinal) && !IsFontFamilySetterValue(n, al))
        {
            RemoveAttr(a);
            Warn("'" + v + "' skipped: network access is disabled.");
            return;
        }

        if (o.ForceDynamic.Count > 0 && v.Contains("StaticResource", StringComparison.Ordinal))
            nv = StaticRes.Replace(nv, m => o.ForceDynamic.Contains(m.Groups[1].Value) ? "{DynamicResource " + m.Groups[1].Value + "}" : m.Value);

        if (v.IndexOf('{') >= 0 && RefersToUnknownPrefix(v, scope))
        {
            RemoveAttr(a);
            Warn("Attribute '" + a.Name + "' removed: it references a type from an unresolved namespace.");
            return;
        }

        if (al is "Source" or "UriSource" or "ImageSource" or "Icon")
        {
            string el = n.Local;
            if (al == "Source" && el is "MediaElement" or "WebBrowser" or "Frame" or "NavigationWindow")
            {
                RemoveAttr(a);
                Warn("<" + el + "> Source ignored: media, web and navigation content is not loaded in previews.");
                return;
            }
            if (PathResolver.LooksLikeResource(v))
            {
                var r = paths.Resolve(v);
                if (r.Kind == ResolveKind.Found && r.Path != null) nv = PathResolver.ToFileUri(ImageShadow.Get(r.Path)); // WPF never opens the user's picture
                else if (r.Kind == ResolveKind.ExternalAssembly && o.AllowsPack(r.Assembly)) { /* keep the pack URI */ }
                else
                {
                    RemoveAttr(a);
                    Warn(r.Kind == ResolveKind.Network
                        ? "'" + v + "' skipped: network access is disabled."
                        : "'" + v + "' " + (r.Kind == ResolveKind.ExternalAssembly ? "lives in assembly '" + r.Assembly + "' (" + o.AssemblyReason + ")" : "was not found") + "; the " + al + " attribute was removed.");
                    return;
                }
            }
        }
        else if ((al == "FontFamily" || al.EndsWith(".FontFamily", StringComparison.Ordinal) || IsFontFamilySetterValue(n, al)) && v.Length > 0 && v[0] != '{')
        {
            nv = RewriteFontFamily(v);
        }

        if (nv != v) edits.Add(new Edit(a.ValueStart, a.ValueEnd - a.ValueStart, XmlText.Encode(nv)));
    }

    /// <summary><c>&lt;Setter Property="FontFamily" Value="/Fonts/#X"/&gt;</c> (also TextElement.FontFamily / TextBlock.FontFamily).</summary>
    private static bool IsFontFamilySetterValue(XNode n, string al)
    {
        if (al != "Value" || n.Local != "Setter") return false;
        var p = n.Attr("Property");
        if (p == null || !p.HasValue) return false;
        string pv = XmlText.Decode(p.Value).Trim();
        return pv == "FontFamily" || pv.EndsWith(".FontFamily", StringComparison.Ordinal);
    }

    private string RewriteFontFamily(string v) =>
        FontFamilyRewriter.Rewrite(v, paths, o.AllowExternalPack, FontFamiliesIn, res.Warnings, o.UserFontDirFor, o.AssemblyReason);

    private bool RefersToUnknownPrefix(string v, NsScope scope)
    {
        foreach (Match m in MarkupPrefix.Matches(v))
            if (IsUnknownPrefix(m.Groups[1].Value, scope)) return true;
        foreach (Match m in StaticTypePrefix.Matches(v))
            if (IsUnknownPrefix(m.Groups[1].Value, scope)) return true;
        return false;
    }

    private bool IsUnknownPrefix(string prefix, NsScope scope)
    {
        if (prefix is "x" or "d" or "mc" or "xml") return false;
        string? uri = scope.Lookup(prefix);
        return uri != null && !tr.IsKnownNamespace(uri);
    }

    /// <summary>Style/ControlTemplate/DataTemplate whose TargetType/DataType names a type from an unresolved namespace.</summary>
    private bool HasUnknownTypeRef(XNode n, NsScope scope)
    {
        foreach (var a in n.Attrs)
        {
            if (a.Name != "TargetType" && a.Name != "DataType") continue;
            var m = TypeAttrPrefix.Match(XmlText.Decode(a.Value));
            if (m.Success && IsUnknownPrefix(m.Groups[1].Value, scope)) return true;
        }
        return false;
    }
}

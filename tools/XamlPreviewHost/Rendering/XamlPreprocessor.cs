using System.Text;
using System.Windows;

namespace XamlPreviewHost.Rendering;

/// <summary>
/// Text-level preparation of XAML for XamlReader.Load. Works on a tolerant tag scan of the ORIGINAL text and produces a list
/// of non-overlapping edits, so every offset in the processed text can be mapped back (see <see cref="EditMap"/>).
///  * Uid="kkN" on every UIElement start tag (maps rendered visuals to source ranges; user x:Uid / Uid are mapped, never replaced)
///  * removes x:Class / x:Subclass / x:ClassModifier / x:FieldModifier / event handlers / EventSetter
///  * promotes d:Text, d:Content, ... to real attributes (option); keeps other d: attributes ignorable
///  * rewrites resource URIs to absolute file:/// URIs, lifts merged dictionaries out of the document
///  * replaces unresolvable custom elements by placeholders and drops their property elements / attributes
/// </summary>
internal sealed partial class XamlPreprocessor
{
    private static readonly HashSet<string> PlaceholderKeep = new(StringComparer.Ordinal)
    {
        "Width", "Height", "MinWidth", "MinHeight", "MaxWidth", "MaxHeight", "Margin", "HorizontalAlignment",
        "VerticalAlignment", "Visibility", "Opacity", "FlowDirection", "Background", "Name", "x:Name", "Uid", "x:Uid",
        "Grid.Row", "Grid.Column", "Grid.RowSpan", "Grid.ColumnSpan", "DockPanel.Dock", "Canvas.Left", "Canvas.Top",
        "Canvas.Right", "Canvas.Bottom", "Panel.ZIndex",
    };

    /// <summary>Types that must never be instantiated from an untrusted XAML file (code execution / network / navigation gadgets).</summary>
    private static readonly HashSet<string> Denied = new(StringComparer.Ordinal)
    {
        "ObjectDataProvider", "XmlDataProvider", "XamlReader", "XamlWriter", "Process", "ProcessStartInfo",
        "WebBrowser", "SoundPlayerAction", "WindowsFormsHost", "Assembly", "AppDomain", "Activator",
    };

    private readonly string src;
    private readonly PreprocessOptions o;
    private readonly TypeResolver tr;
    private readonly PathResolver paths;
    private readonly List<Edit> edits = new();
    private readonly PreprocessResult res = new();
    private readonly HashSet<string> usedUids = new(StringComparer.Ordinal);
    private readonly HashSet<string> warned = new(StringComparer.Ordinal);
    /// <summary>Elements replaced by the host element of a source type: their property elements follow.</summary>
    private readonly Dictionary<XNode, (string Name, Type Type)> sourceElements = new();
    private int uidCounter;
    private bool gridPolyfillNoted;
    private readonly Dictionary<string, IReadOnlyList<string>> fontDirCache = new(StringComparer.OrdinalIgnoreCase);

    private IReadOnlyList<string> FontFamiliesIn(string dir)
    {
        if (!fontDirCache.TryGetValue(dir, out var l)) fontDirCache[dir] = l = FontFamilyRewriter.ScanDirectory(dir);
        return l;
    }

    private XamlPreprocessor(string text, PreprocessOptions options, TypeResolver resolver, PathResolver pathResolver)
    {
        src = text;
        o = options;
        tr = resolver;
        paths = pathResolver;
    }

    public static PreprocessResult Run(string text, PreprocessOptions options, TypeResolver resolver, PathResolver paths) =>
        new XamlPreprocessor(text, options, resolver, paths).Execute();

    private PreprocessResult Execute()
    {
        var roots = XmlScanner.Scan(src);
        RemoveXmlDeclaration();
        if (roots.Count > 0) Walk(roots[0], new NsScope(null), null);
        res.Text = EditMap.Apply(src, edits, res.Warnings, out var map);
        res.Map = map;
        return res;
    }

    private void RemoveXmlDeclaration()
    {
        int i = 0;
        while (i < src.Length && (src[i] == '\uFEFF' || char.IsWhiteSpace(src[i]))) i++;
        if (string.CompareOrdinal(src, i, "<?xml", 0, 5) != 0) return;
        int end = src.IndexOf("?>", i, StringComparison.Ordinal);
        // the stream is always re-encoded as UTF-8: a declared encoding="utf-16" would make the parser fail
        if (end > 0) edits.Add(new Edit(i, end + 2 - i, ""));
    }

    private void Warn(string message)
    {
        if (warned.Add(message)) res.Warnings.Add(message);
    }

    private void Remove(XNode n) => edits.Add(new Edit(n.TagStart, n.ElementEnd - n.TagStart, ""));

    private static void SplitName(string name, out string prefix, out string local)
    {
        int i = name.IndexOf(':');
        prefix = i < 0 ? "" : name.Substring(0, i);
        local = i < 0 ? name : name.Substring(i + 1);
    }

    private string? KeyOf(XNode n, NsScope scope)
    {
        foreach (var a in n.Attrs)
        {
            SplitName(a.Name, out var p, out var l);
            if (l == "Key" && p.Length > 0 && scope.Lookup(p) == TypeResolver.XamlNs) return XmlText.Decode(a.Value);
        }
        return null;
    }

    // ------------------------------------------------------------------ element walk

    private void Walk(XNode n, NsScope parentScope, string? placeholderOwner)
    {
        var scope = new NsScope(parentScope);
        foreach (var a in n.Attrs)
        {
            if (a.Name == "xmlns") scope.Set("", XmlText.Decode(a.Value));
            else if (a.Name.StartsWith("xmlns:", StringComparison.Ordinal)) scope.Set(a.Name.Substring(6), XmlText.Decode(a.Value));
        }

        string prefix = n.Prefix, local = n.Local;
        string? uri = scope.Lookup(prefix);
        if (n.Parent == null)
        {
            res.RootLocal = local;
            res.RootUri = uri;
        }

        // <Image.Source>\\server\a.png</Image.Source>, <BitmapImage>…, <Setter.Value>…
        if (n.Parent != null && n.EndTagStart >= 0 && n.Children.Count == 0 && local.Substring(local.LastIndexOf('.') + 1) is "Source" or "UriSource" or "ImageSource" or "Icon" or "Cursor" or "FontFamily" or "Value" or "BitmapImage" or "BitmapFrame" or "Uri"
            && paths.IsBlocked(XmlText.Decode(src.Substring(n.TagEnd, n.EndTagStart - n.TagEnd))))
        {
            Warn("<" + n.Name + "> removed: network access is disabled.");
            Remove(n);
            return;
        }

        int dot = local.IndexOf('.');
        if (dot >= 0)
        {
            if (n.Parent != null && sourceElements.TryGetValue(n.Parent, out var host) && n.Parent.Local == local.Substring(0, dot))
            {
                WalkSourceProperty(n, scope, host, local.Substring(dot + 1));
                return;
            }
            WalkPropertyElement(n, scope, uri, local, dot, placeholderOwner);
            return;
        }
        if (uri == TypeResolver.BlendNs || uri == TypeResolver.McNs) return; // ignorable / compatibility content stays untouched

        bool isX = uri == TypeResolver.XamlNs;
        Type? type = null;
        bool unknown = false;
        if (!isX)
        {
            type = uri == null ? null : tr.Resolve(uri, local);
            bool clr = uri != null && uri.StartsWith("clr-namespace:", StringComparison.Ordinal);
            unknown = uri == null || !tr.IsKnownNamespace(uri) || (type == null && clr);
        }

        // ---- a project type that cannot be loaded is expanded from its source
        SourceTypeInfo? source = null;
        string? whyNot = null;
        if (unknown && n.Parent != null && o.Sources?.Find(uri, local, o.ContextRoot) is { } found)
        {
            whyNot = ExpansionLimits.Check(o.Chain, found.Id);
            if (whyNot == null)
            {
                source = found;
                unknown = false;
            }
        }

        // ---- whole-element removals (decided before any other edit of this element)
        if (o.Sandbox && Denied.Contains(local))
        {
            string? dk = KeyOf(n, scope);
            if (dk != null) res.RemovedKeys.Add(dk);
            Warn("<" + n.Name + "> removed: it can run code or access the network and the workspace is not trusted.");
            Remove(n);
            return;
        }
        if (!unknown && uri == TypeResolver.PresentationNs && local == "EventSetter")
        {
            Remove(n);
            return;
        }
        if (!isX && !unknown && HasUnknownTypeRef(n, scope))
        {
            string? k = KeyOf(n, scope);
            if (k != null) res.RemovedKeys.Add(k);
            Warn("<" + n.Name + "> removed: it targets a type from an unresolved namespace.");
            Remove(n);
            return;
        }
        if (unknown && n.Parent != null)
        {
            string? k = KeyOf(n, scope);
            bool inResources = n.Parent.Local == "ResourceDictionary" || n.Parent.Local.EndsWith(".Resources", StringComparison.Ordinal);
            if (k != null || inResources)
            {
                if (k != null) res.RemovedKeys.Add(k);
                Warn("Resource <" + n.Name + "> removed: its type is not available (" + o.AssemblyReason + ").");
                Remove(n);
                return;
            }
        }
        if (!unknown && local == "ResourceDictionary" && uri == TypeResolver.PresentationNs && n.Parent != null)
        {
            var sa = n.Attr("Source");
            if (sa != null && sa.HasValue)
            {
                HandleDictionarySource(n, sa);
                return;
            }
        }

        // ---- the element itself
        bool placeholder = unknown && o.TolerateUnknown;
        string? phName = null;
        var kept = new HashSet<string>(StringComparer.Ordinal);
        if (placeholder)
        {
            int contentChildren = n.Children.Count(c => !c.Local.Contains('.')); // property elements are dropped/renamed
            bool hasText = contentChildren == 0 && HasDirectText(n);
            phName = hasText ? "TextBlock" : contentChildren > 0 ? "Grid" : "Border";
            o.Placeholders?.Add(new PlaceholderInfo(n.Local, whyNot ?? (uri == null ? "undeclaredPrefix" : "unresolved")));
            edits.Add(new Edit(n.NameStart, n.NameEnd - n.NameStart, phName));
            if (n.EndTagStart >= 0) edits.Add(new Edit(n.EndTagStart + 2, n.Name.Length, phName));
            string why = whyNot == "cycle" ? "user controls use each other in a cycle"
                : whyNot == "depth" ? "user controls are nested deeper than " + ExpansionLimits.MaxDepth
                : uri == null ? "its xmlns prefix is not declared" : o.AssemblyReason;
            Warn("Unknown type '" + n.Name + "' is shown as a placeholder (" + why + ").");
        }

        if (!unknown && !placeholder && uri == TypeResolver.PresentationNs)
        {
            if (o.GridShorthandPolyfill && local == "Grid")
            {
                var ge = GridShorthand.Plan(src, n, res.Warnings, out bool expanded);
                edits.AddRange(ge);
                if (expanded && !gridPolyfillNoted)
                {
                    gridPolyfillNoted = true;
                    Warn("Grid ColumnDefinitions/RowDefinitions shorthand needs WPF of .NET 10; it is expanded for this preview (the host runs on an older WPF).");
                }
            }
            if (o.StripThemeMode && n.Parent == null && n.Attr("ThemeMode") is { } tm)
            {
                RemoveAttr(tm); // the theme itself is merged by Renderer.ApplyTheme
            }
        }

        var inject = new StringBuilder();
        bool skipChildren = false;
        if (source != null)
        {
            var host = SourceHost.For(tr, source);
            type = host.Type;
            sourceElements[n] = host;
            string name = "kkw:" + host.Name;
            edits.Add(new Edit(n.NameStart, n.NameEnd - n.NameStart, name));
            if (n.EndTagStart >= 0) edits.Add(new Edit(n.EndTagStart + 2, n.Name.Length, name));
            string token = string.Join(ExpansionLimits.ChainSeparator, o.Chain.Append(source.Id));
            inject.Append(" xmlns:kkw=\"").Append(TypeResolver.PresentationNs)
                .Append("\" xmlns:kkp=\"clr-namespace:XamlPreviewHost.Rendering;assembly=").Append(typeof(SourceExpansion).Assembly.GetName().Name)
                .Append("\" kkp:SourceExpansion.Token=\"").Append(XmlText.Encode(token)).Append('"');
            if (!SourceHost.AcceptsContent(type) && n.EndTagStart >= 0 && (HasDirectText(n) || n.Children.Any(c => !c.Local.Contains('.'))))
            {
                skipChildren = true;
                edits.Add(new Edit(n.TagEnd, n.EndTagStart - n.TagEnd, ""));
                Warn("The content of <" + n.Name + "> is not shown: its base class " + host.Name + " takes no content.");
            }
        }

        string? userUid = ProcessAttrs(n, scope, type, placeholder, kept, source);

        if (placeholder) inject.Append(PlaceholderStyle(phName!, kept));
        bool uiElement = placeholder || (type != null && typeof(UIElement).IsAssignableFrom(type));
        if (o.AssignUids && uiElement)
        {
            string uid = userUid ?? NextUid();
            if (usedUids.Add(uid))
            {
                if (userUid == null) inject.Append(" Uid=\"").Append(uid).Append('"');
                res.Sources.Add(new SourceEntry { Uid = uid, Start = n.TagStart, End = n.ElementEnd, TagEnd = n.TagEnd });
            }
            else if (userUid != null)
            {
                Warn("Duplicate Uid '" + userUid + "' is not mapped to a source range.");
            }
        }
        if (inject.Length > 0) edits.Add(new Edit(n.NameEnd, 0, inject.ToString()));

        if (!skipChildren)
            foreach (var child in n.Children) Walk(child, scope, placeholder ? phName : null);
    }

    private static bool HasSettableProperty(Type type, string name) =>
        type.GetProperties().Any(p => p.Name == name && (p.SetMethod?.IsPublic == true || p.PropertyType != typeof(string)));

    /// <summary><c>&lt;local:Card.Resources&gt;</c> of an expanded element moves to the host element; unknown properties are dropped.</summary>
    private void WalkSourceProperty(XNode n, NsScope scope, (string Name, Type Type) host, string prop)
    {
        if (!HasSettableProperty(host.Type, prop))
        {
            Warn("Property element <" + n.Name + "> is not applied in a source preview.");
            Remove(n);
            return;
        }
        string renamed = "kkw:" + host.Name + "." + prop;
        edits.Add(new Edit(n.NameStart, n.NameEnd - n.NameStart, renamed));
        if (n.EndTagStart >= 0) edits.Add(new Edit(n.EndTagStart + 2, n.Name.Length, renamed));
        foreach (var c in n.Children) Walk(c, scope, null);
    }

    /// <summary>Non-whitespace text directly inside the element (outside of child elements).</summary>
    private bool HasDirectText(XNode n)
    {
        if (n.EndTagStart < 0) return false;
        int pos = n.TagEnd;
        foreach (var c in n.Children)
        {
            if (src.AsSpan(pos, Math.Max(0, c.TagStart - pos)).Trim().Length > 0) return true;
            pos = c.ElementEnd;
        }
        return src.AsSpan(pos, Math.Max(0, n.EndTagStart - pos)).Trim().Length > 0;
    }

    private string NextUid()
    {
        string uid;
        do uid = "kk" + (++uidCounter);
        while (usedUids.Contains(uid));
        return uid;
    }

    private void WalkPropertyElement(XNode n, NsScope scope, string? uri, string local, int dot, string? placeholderOwner)
    {
        if (uri == TypeResolver.BlendNs || uri == TypeResolver.McNs) return;
        string prop = local.Substring(dot + 1);
        if (uri == null || !tr.IsKnownNamespace(uri))
        {
            if (placeholderOwner != null && prop == "Resources")
            {
                string renamed = placeholderOwner + "." + prop;
                edits.Add(new Edit(n.NameStart, n.NameEnd - n.NameStart, renamed));
                if (n.EndTagStart >= 0) edits.Add(new Edit(n.EndTagStart + 2, n.Name.Length, renamed));
                foreach (var c in n.Children) Walk(c, scope, null);
                return;
            }
            Warn("Property element <" + n.Name + "> removed: its owner type is not available.");
            Remove(n);
            return;
        }
        foreach (var c in n.Children) Walk(c, scope, null);
    }

    private void HandleDictionarySource(XNode n, XAttr sa)
    {
        string v = XmlText.Decode(sa.Value);
        var r = paths.Resolve(v);
        switch (r.Kind)
        {
            case ResolveKind.Found:
                if (r.Path != null && !res.DictionaryRefs.Contains(r.Path)) res.DictionaryRefs.Add(r.Path);
                Remove(n);
                break;
            case ResolveKind.ExternalAssembly when o.WpfMajor < 9 && r.Assembly?.Split(';')[0] == "PresentationFramework.Fluent":
                Warn("Merged dictionary '" + v + "' needs WPF of .NET 9 or newer; this host runs WPF " + o.WpfMajor + ".");
                Remove(n);
                break;
            case ResolveKind.ExternalAssembly when o.AllowsPack(r.Assembly):
                break; // left in place: a framework dictionary, or one from the (trusted) project assemblies
            case ResolveKind.ExternalAssembly:
                Warn("Merged dictionary '" + v + "' lives in assembly '" + r.Assembly + "' (" + o.AssemblyReason + ").");
                Remove(n);
                break;
            case ResolveKind.Network:
                Warn("Merged dictionary '" + v + "' skipped: network access is disabled.");
                Remove(n);
                break;
            default:
                Warn("Merged dictionary '" + v + "' was not found.");
                Remove(n);
                break;
        }
    }

    private static string PlaceholderStyle(string ph, HashSet<string> kept)
    {
        var sb = new StringBuilder();
        if (ph == "Border")
        {
            sb.Append(" BorderBrush=\"#FFD04040\" BorderThickness=\"1\"");
            if (!kept.Contains("Background")) sb.Append(" Background=\"#22D04040\"");
        }
        else if (ph == "Grid")
        {
            if (!kept.Contains("Background")) sb.Append(" Background=\"#22D04040\"");
        }
        else
        {
            sb.Append(" Foreground=\"#FFD04040\"");
        }
        if (ph != "TextBlock")
        {
            if (!kept.Contains("MinWidth")) sb.Append(" MinWidth=\"24\"");
            if (!kept.Contains("MinHeight")) sb.Append(" MinHeight=\"16\"");
        }
        return sb.ToString();
    }
}

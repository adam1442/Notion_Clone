namespace XamlPreviewHost.Rendering;

internal sealed class XAttr
{
    public string Name = "";
    public string Value = "";
    public int NameStart, NameEnd;
    /// <summary>Value range WITHOUT the quotes.</summary>
    public int ValueStart, ValueEnd;
    /// <summary>Offset after the closing quote (== NameEnd when the attribute has no value).</summary>
    public int AttrEnd;
    public char Quote = '"';
    public bool HasValue;
}

internal sealed class XNode
{
    public string Name = "";
    public int TagStart, NameStart, NameEnd, TagEnd;
    /// <summary>Offset after the end tag (or after the start tag for self-closing / unclosed elements).</summary>
    public int ElementEnd;
    public int EndTagStart = -1;
    public bool SelfClosing;
    public XNode? Parent;
    public List<XAttr> Attrs = new();
    public List<XNode> Children = new();

    public string Prefix
    {
        get
        {
            int i = Name.IndexOf(':');
            return i < 0 ? "" : Name.Substring(0, i);
        }
    }

    public string Local
    {
        get
        {
            int i = Name.IndexOf(':');
            return i < 0 ? Name : Name.Substring(i + 1);
        }
    }

    public XAttr? Attr(string name)
    {
        foreach (var a in Attrs)
            if (a.Name == name) return a;
        return null;
    }
}

/// <summary>
/// Tolerant tag scanner for XAML source. It never throws: on malformed input it stops and returns what it has,
/// the real parser then reports the error (mapped back through the edit map). Every offset is into the scanned text.
/// </summary>
internal static class XmlScanner
{
    public static List<XNode> Scan(string text)
    {
        var roots = new List<XNode>();
        var stack = new List<XNode>();
        int n = text.Length;
        int i = 0;

        while (i < n)
        {
            int lt = text.IndexOf('<', i);
            if (lt < 0) break;
            i = lt;

            if (Starts(text, i, "<!--"))
            {
                int j = text.IndexOf("-->", i + 4, StringComparison.Ordinal);
                if (j < 0) break;
                i = j + 3;
                continue;
            }
            if (Starts(text, i, "<![CDATA["))
            {
                int j = text.IndexOf("]]>", i + 9, StringComparison.Ordinal);
                if (j < 0) break;
                i = j + 3;
                continue;
            }
            if (Starts(text, i, "<?"))
            {
                int j = text.IndexOf("?>", i + 2, StringComparison.Ordinal);
                if (j < 0) break;
                i = j + 2;
                continue;
            }
            if (Starts(text, i, "<!"))
            {
                int j = text.IndexOf('>', i + 2);
                if (j < 0) break;
                i = j + 1;
                continue;
            }
            if (Starts(text, i, "</"))
            {
                int gt = text.IndexOf('>', i + 2);
                if (gt < 0) break;
                string name = text.Substring(i + 2, gt - i - 2).Trim();
                int k = stack.Count - 1;
                while (k >= 0 && stack[k].Name != name) k--;
                if (k >= 0)
                {
                    for (int m = stack.Count - 1; m > k; m--)
                        stack[m].ElementEnd = i; // implicitly closed
                    stack[k].EndTagStart = i;
                    stack[k].ElementEnd = gt + 1;
                    stack.RemoveRange(k, stack.Count - k);
                }
                i = gt + 1;
                continue;
            }

            // start tag
            int p = i + 1;
            int nameStart = p;
            while (p < n && !char.IsWhiteSpace(text[p]) && text[p] != '/' && text[p] != '>') p++;
            if (p == nameStart)
            {
                i++;
                continue;
            }
            var node = new XNode
            {
                Name = text.Substring(nameStart, p - nameStart),
                TagStart = i,
                NameStart = nameStart,
                NameEnd = p,
            };

            bool closed = false;
            bool aborted = false;
            while (p < n)
            {
                while (p < n && char.IsWhiteSpace(text[p])) p++;
                if (p >= n) { aborted = true; break; }
                char c = text[p];
                if (c == '>') { p++; closed = true; break; }
                if (c == '/')
                {
                    if (p + 1 < n && text[p + 1] == '>')
                    {
                        node.SelfClosing = true;
                        p += 2;
                        closed = true;
                        break;
                    }
                    p++;
                    continue;
                }

                var a = new XAttr { NameStart = p };
                while (p < n && !char.IsWhiteSpace(text[p]) && text[p] != '=' && text[p] != '/' && text[p] != '>') p++;
                a.NameEnd = p;
                a.Name = text.Substring(a.NameStart, a.NameEnd - a.NameStart);
                if (a.Name.Length == 0) { p++; continue; }

                int q = p;
                while (q < n && char.IsWhiteSpace(text[q])) q++;
                if (q < n && text[q] == '=')
                {
                    q++;
                    while (q < n && char.IsWhiteSpace(text[q])) q++;
                    if (q >= n) { aborted = true; break; }
                    char quote = text[q];
                    if (quote == '"' || quote == '\'')
                    {
                        int end = text.IndexOf(quote, q + 1);
                        if (end < 0) { aborted = true; break; }
                        a.Quote = quote;
                        a.ValueStart = q + 1;
                        a.ValueEnd = end;
                        a.AttrEnd = end + 1;
                        a.HasValue = true;
                        p = end + 1;
                    }
                    else
                    {
                        // unquoted (malformed): swallow so scanning can continue; the parser will complain
                        int end = q;
                        while (end < n && !char.IsWhiteSpace(text[end]) && text[end] != '>') end++;
                        a.ValueStart = q;
                        a.ValueEnd = end;
                        a.AttrEnd = end;
                        a.HasValue = false;
                        p = end;
                    }
                    a.Value = text.Substring(a.ValueStart, a.ValueEnd - a.ValueStart);
                }
                else
                {
                    a.ValueStart = a.ValueEnd = a.AttrEnd = a.NameEnd;
                }
                node.Attrs.Add(a);
            }
            if (aborted && !closed)
            {
                break;
            }

            node.TagEnd = p;
            node.ElementEnd = p;
            node.Parent = stack.Count > 0 ? stack[stack.Count - 1] : null;
            if (node.Parent != null) node.Parent.Children.Add(node);
            else roots.Add(node);
            if (!node.SelfClosing) stack.Add(node);
            i = p;
        }

        foreach (var open in stack)
            if (open.ElementEnd < open.TagEnd) open.ElementEnd = n;
        foreach (var open in stack)
            open.ElementEnd = n;
        return roots;
    }

    private static bool Starts(string text, int i, string token) =>
        string.CompareOrdinal(text, i, token, 0, token.Length) == 0;
}

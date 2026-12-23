using System.Text;

namespace XamlPreviewHost.Rendering;

/// <summary>Offset &lt;-&gt; (line, col) for a text. Lines and columns are 1-based; \r\n, \n and lone \r end a line.</summary>
internal sealed class LineIndex
{
    private readonly List<int> starts = new() { 0 };
    private readonly int length;

    public LineIndex(string text)
    {
        length = text.Length;
        for (int i = 0; i < text.Length; i++)
        {
            char c = text[i];
            if (c == '\n') starts.Add(i + 1);
            else if (c == '\r')
            {
                if (i + 1 < text.Length && text[i + 1] == '\n') i++;
                starts.Add(i + 1);
            }
        }
    }

    public (int Line, int Col) ToLineCol(int offset)
    {
        offset = Math.Clamp(offset, 0, length);
        int idx = starts.BinarySearch(offset);
        if (idx < 0) idx = ~idx - 1;
        return (idx + 1, offset - starts[idx] + 1);
    }

    public int ToOffset(int line, int col)
    {
        if (line < 1) line = 1;
        if (line > starts.Count) return length;
        int off = starts[line - 1] + Math.Max(0, col - 1);
        return Math.Min(off, length);
    }
}

/// <summary>A replacement of [Start, Start+Length) in the ORIGINAL text by Text (Length 0 = pure insertion).</summary>
internal sealed class Edit
{
    public Edit(int start, int length, string text, int? mapTo = null)
    {
        Start = start;
        Length = length;
        Text = text;
        MapTo = mapTo;
    }

    /// <summary>Original offset reported for positions INSIDE the inserted text (default: the start of the edit).</summary>
    public int? MapTo { get; }

    public int Start { get; }
    public int Length { get; }
    public string Text { get; }
}

/// <summary>
/// Result of applying edits: maps offsets of the processed text back to the original text, so parser line/column
/// numbers (which refer to the processed text) can be reported against what the user actually typed.
/// </summary>
internal sealed class EditMap
{
    private readonly int[] origStart;
    private readonly int[] origLen;
    private readonly int[] procStart;
    private readonly int[] procLen;
    private readonly int[] mapTo;

    private EditMap(int[] os, int[] ol, int[] ps, int[] pl, int[] mt)
    {
        mapTo = mt;
        origStart = os;
        origLen = ol;
        procStart = ps;
        procLen = pl;
    }

    public static string Apply(string source, List<Edit> edits, List<string> warnings, out EditMap map)
    {
        edits.Sort((a, b) => a.Start != b.Start ? a.Start.CompareTo(b.Start) : a.Length.CompareTo(b.Length));
        var kept = new List<Edit>(edits.Count);
        int lastEnd = 0;
        foreach (var e in edits)
        {
            if (e.Start < lastEnd || e.Start + e.Length > source.Length)
            {
                warnings.Add("internal: overlapping preprocessing edit skipped at offset " + e.Start);
                continue;
            }
            kept.Add(e);
            lastEnd = e.Start + e.Length;
        }

        var sb = new StringBuilder(source.Length + kept.Count * 16);
        var os = new int[kept.Count];
        var ol = new int[kept.Count];
        var ps = new int[kept.Count];
        var pl = new int[kept.Count];
        var mt = new int[kept.Count];
        int pos = 0;
        for (int i = 0; i < kept.Count; i++)
        {
            var e = kept[i];
            sb.Append(source, pos, e.Start - pos);
            os[i] = e.Start;
            ol[i] = e.Length;
            ps[i] = sb.Length;
            pl[i] = e.Text.Length;
            mt[i] = e.MapTo ?? e.Start;
            sb.Append(e.Text);
            pos = e.Start + e.Length;
        }
        sb.Append(source, pos, source.Length - pos);
        map = new EditMap(os, ol, ps, pl, mt);
        return sb.ToString();
    }

    public int ToOriginal(int processedOffset)
    {
        // last edit whose processed start is <= offset
        int lo = 0, hi = procStart.Length - 1, found = -1;
        while (lo <= hi)
        {
            int mid = (lo + hi) >> 1;
            if (procStart[mid] <= processedOffset)
            {
                found = mid;
                lo = mid + 1;
            }
            else hi = mid - 1;
        }
        if (found < 0) return processedOffset;
        int into = processedOffset - procStart[found];
        if (into < procLen[found])
            return mapTo[found]; // inside inserted/replaced text -> start of the edit (or the explicit MapTo, e.g. the removed attribute)
        return origStart[found] + origLen[found] + (processedOffset - (procStart[found] + procLen[found]));
    }
}

internal static class XmlText
{
    public static string Decode(string s)
    {
        if (s.IndexOf('&') < 0) return s;
        return s.Replace("&lt;", "<").Replace("&gt;", ">").Replace("&quot;", "\"").Replace("&apos;", "'").Replace("&amp;", "&");
    }

    public static string Encode(string s) =>
        s.Replace("&", "&amp;").Replace("<", "&lt;").Replace("\"", "&quot;").Replace("'", "&apos;");
}

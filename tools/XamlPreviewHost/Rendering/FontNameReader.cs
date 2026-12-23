using System.Text;

namespace XamlPreviewHost.Rendering;

internal sealed class FontFace
{
    /// <summary>Every family name in the file (name ids 1 and 16, all languages) — WPF matches <c>#Family</c> against any of them.</summary>
    public List<string> Families = new();
    public string? FullName;
    public int Weight = 400;
    public bool Italic;
    public bool FixedPitch;
    public bool Symbol;
}

/// <summary>
/// Minimal, WPF-free sfnt reader (TTF/OTF/TTC): family names (localized), weight, italic, fixed pitch (post.isFixedPitch) and symbol
/// (cmap platform 3 / encoding 0). Reads only the table directory and the few tables it needs, so scanning a font folder stays cheap.
/// Never throws: a broken file yields an empty list.
/// </summary>
internal static class FontNameReader
{
    public static readonly string[] Extensions = { ".ttf", ".otf", ".ttc", ".otc" };

    public static bool IsFontFile(string path)
    {
        string ext = Path.GetExtension(path);
        foreach (var e in Extensions)
            if (string.Equals(ext, e, StringComparison.OrdinalIgnoreCase)) return true;
        return false;
    }

    public static List<FontFace> ReadFile(string path)
    {
        try
        {
            using var fs = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            return Read(fs);
        }
        catch
        {
            return new List<FontFace>();
        }
    }

    public static List<FontFace> Read(byte[] data) => Read(new MemoryStream(data, false));

    public static List<FontFace> Read(Stream s)
    {
        var faces = new List<FontFace>();
        try
        {
            if (s.Length < 12) return faces;
            uint tag = U32(s, 0);
            var offsets = new List<long>();
            if (tag == 0x74746366) // 'ttcf'
            {
                uint n = Math.Min(U32(s, 8), 256);
                for (uint i = 0; i < n; i++) offsets.Add(U32(s, 12 + 4 * i));
            }
            else offsets.Add(0);
            foreach (var off in offsets)
            {
                var f = ReadFace(s, off);
                if (f != null && f.Families.Count > 0) faces.Add(f);
            }
        }
        catch
        {
            // truncated / not a font
        }
        return faces;
    }

    private static FontFace? ReadFace(Stream s, long off)
    {
        uint ver = U32(s, off);
        if (ver != 0x00010000 && ver != 0x4F54544F && ver != 0x74727565) return null; // 1.0 | 'OTTO' | 'true'
        int numTables = U16(s, off + 4);
        var tables = new Dictionary<string, (long Off, long Len)>(StringComparer.Ordinal);
        for (int i = 0; i < numTables && i < 128; i++)
        {
            long rec = off + 12 + 16L * i;
            string name = Encoding.ASCII.GetString(Bytes(s, rec, 4));
            tables[name] = (U32(s, rec + 8), U32(s, rec + 12));
        }
        if (!tables.TryGetValue("name", out var nt)) return null;

        var face = new FontFace();
        ReadNames(s, nt.Off, nt.Len, face);

        if (tables.TryGetValue("OS/2", out var os2) && os2.Len >= 6)
        {
            face.Weight = U16(s, os2.Off + 4);
            if (face.Weight is < 1 or > 1000) face.Weight = 400;
            if (os2.Len >= 64) face.Italic = (U16(s, os2.Off + 62) & 1) != 0;
        }
        if (tables.TryGetValue("post", out var post) && post.Len >= 16) face.FixedPitch = U32(s, post.Off + 12) != 0;
        if (tables.TryGetValue("cmap", out var cmap) && cmap.Len >= 4)
        {
            int n = Math.Min(U16(s, cmap.Off + 2), 64);
            for (int i = 0; i < n; i++)
            {
                long r = cmap.Off + 4 + 8L * i;
                if (U16(s, r) == 3 && U16(s, r + 2) == 0) face.Symbol = true;
            }
        }
        return face;
    }

    private static void ReadNames(Stream s, long off, long len, FontFace face)
    {
        int count = U16(s, off + 2);
        int strOff = U16(s, off + 4);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        for (int i = 0; i < count && i < 2048; i++)
        {
            long r = off + 6 + 12L * i;
            int platform = U16(s, r), id = U16(s, r + 6), length = U16(s, r + 8), so = U16(s, r + 10);
            if (id is not (1 or 4 or 16)) continue;
            if (length == 0 || length > 512 || strOff + so + length > len) continue;
            byte[] raw = Bytes(s, off + strOff + so, length);
            string text = (platform is 0 or 3 ? Encoding.BigEndianUnicode.GetString(raw) : Encoding.Latin1.GetString(raw)).Trim('\0', ' ');
            if (text.Length == 0) continue;
            if (id == 4)
            {
                face.FullName ??= text;
                continue;
            }
            if (seen.Add(text)) face.Families.Add(text);
        }
    }

    private static byte[] Bytes(Stream s, long pos, int n)
    {
        var b = new byte[n];
        s.Seek(pos, SeekOrigin.Begin);
        int got = 0;
        while (got < n)
        {
            int r = s.Read(b, got, n - got);
            if (r <= 0) throw new EndOfStreamException();
            got += r;
        }
        return b;
    }

    private static int U16(Stream s, long pos)
    {
        var b = Bytes(s, pos, 2);
        return (b[0] << 8) | b[1];
    }

    private static uint U32(Stream s, long pos)
    {
        var b = Bytes(s, pos, 4);
        return ((uint)b[0] << 24) | ((uint)b[1] << 16) | ((uint)b[2] << 8) | b[3];
    }
}

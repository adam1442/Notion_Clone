using System.Text;

namespace XamlPreviewHost.Protocol;

/// <summary>
/// LSP-style framing, identical to what the editor already speaks to language servers:
///   Content-Length: N\r\n [other headers\r\n] \r\n + N bytes of UTF-8 JSON.
/// </summary>
public static class Framing
{
    public const int MaxHeaderBytes = 8 * 1024;
    public const int MaxBodyBytes = 64 * 1024 * 1024;

    /// <summary>Reads one frame body. Returns null at end of stream. Throws InvalidDataException on garbage.</summary>
    public static byte[]? ReadFrame(Stream s)
    {
        int contentLength = -1;
        var line = new StringBuilder(64);
        int headerBytes = 0;
        bool anyHeader = false;

        while (true)
        {
            int b = s.ReadByte();
            if (b < 0)
            {
                if (!anyHeader && line.Length == 0) return null;
                throw new EndOfStreamException("stream ended inside a frame header");
            }
            if (++headerBytes > MaxHeaderBytes) throw new InvalidDataException("frame header too large");
            if (b == '\n')
            {
                string text = line.ToString().TrimEnd('\r');
                line.Clear();
                if (text.Length == 0)
                {
                    if (!anyHeader) continue; // tolerate stray blank lines between frames
                    break;
                }
                anyHeader = true;
                int colon = text.IndexOf(':');
                if (colon > 0 && text.AsSpan(0, colon).Trim().Equals("Content-Length", StringComparison.OrdinalIgnoreCase))
                {
                    if (!int.TryParse(text.AsSpan(colon + 1).Trim(), out contentLength) || contentLength < 0)
                        throw new InvalidDataException("invalid Content-Length");
                }
            }
            else
            {
                line.Append((char)b);
            }
        }

        if (contentLength < 0) throw new InvalidDataException("missing Content-Length");
        if (contentLength > MaxBodyBytes) throw new InvalidDataException("frame body too large: " + contentLength);

        var body = new byte[contentLength];
        int read = 0;
        while (read < contentLength)
        {
            int n = s.Read(body, read, contentLength - read);
            if (n <= 0) throw new EndOfStreamException("stream ended inside a frame body");
            read += n;
        }
        return body;
    }

    public static void WriteFrame(Stream s, byte[] payload)
    {
        byte[] header = Encoding.ASCII.GetBytes("Content-Length: " + payload.Length + "\r\n\r\n");
        s.Write(header, 0, header.Length);
        s.Write(payload, 0, payload.Length);
        s.Flush();
    }
}

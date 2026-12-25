namespace ProfilerHost.Core.Protocol;

public enum LineStatus { Line, TooLong, EndOfStream }

/// <summary>
/// Splits a byte stream on '\n' with a hard size limit. An oversized line is discarded up to its newline (memory stays
/// bounded) and reported once as <see cref="LineStatus.TooLong"/>; reading then continues with the next line.
/// </summary>
public sealed class LineReader(Stream stream, int maxBytes = ProtocolInfo.MaxLineBytes)
{
    private readonly byte[] _chunk = new byte[8192];
    private int _start;
    private int _end;

    public async Task<(LineStatus Status, byte[] Line)> ReadAsync(CancellationToken ct = default)
    {
        var line = new MemoryStream();
        var tooLong = false;
        while (true)
        {
            if (_start == _end)
            {
                _start = 0;
                _end = await stream.ReadAsync(_chunk, ct).ConfigureAwait(false);
                if (_end == 0)
                {
                    if (tooLong) return (LineStatus.TooLong, []);
                    // A final line without a newline is still delivered.
                    return line.Length > 0 ? (LineStatus.Line, Trim(line)) : (LineStatus.EndOfStream, []);
                }
            }

            var newline = Array.IndexOf(_chunk, (byte)'\n', _start, _end - _start);
            var count = (newline < 0 ? _end : newline) - _start;
            if (!tooLong && line.Length + count > maxBytes)
            {
                tooLong = true;
                line = new MemoryStream();
            }
            if (!tooLong) line.Write(_chunk, _start, count);
            _start += count;
            if (newline < 0) continue;
            _start++;
            return tooLong ? (LineStatus.TooLong, []) : (LineStatus.Line, Trim(line));
        }
    }

    private static byte[] Trim(MemoryStream line)
    {
        ReadOnlySpan<byte> s = line.GetBuffer().AsSpan(0, (int)line.Length);
        if (s.StartsWith("\uFEFF"u8)) s = s[3..];
        if (s.Length > 0 && s[^1] == (byte)'\r') s = s[..^1];
        return s.ToArray();
    }
}

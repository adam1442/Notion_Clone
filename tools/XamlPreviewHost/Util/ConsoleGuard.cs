using System.Text;

namespace XamlPreviewHost.Util;

/// <summary>
/// stdin/stdout carry the framed protocol, but loaded project code shares the process: a single Console.WriteLine would
/// corrupt a frame and a Console.ReadLine would eat requests. Call AFTER the raw streams were opened.
/// </summary>
internal static class ConsoleGuard
{
    public const int MaxChars = 64 * 1024;

    public static void Apply()
    {
        Console.SetOut(new BoundedTextWriter(Console.Error, MaxChars));
        Console.SetIn(TextReader.Null);
    }
}

/// <summary>Forwards at most <c>limit</c> characters to <c>inner</c>, drops the rest and never throws.</summary>
internal sealed class BoundedTextWriter : TextWriter
{
    private readonly TextWriter inner;
    private int left;

    public BoundedTextWriter(TextWriter inner, int limit)
    {
        this.inner = inner;
        left = limit;
    }

    public override Encoding Encoding => inner.Encoding;

    public override void Write(char value) => Write(new[] { value }, 0, 1);

    public override void Write(string? value)
    {
        if (value != null) Write(value.ToCharArray(), 0, value.Length);
    }

    public override void Write(char[] buffer, int index, int count)
    {
        lock (inner)
        {
            int n = Math.Min(count, left);
            if (n <= 0) return;
            left -= n;
            try
            {
                inner.Write(buffer, index, n);
                inner.Flush();
            }
            catch (Exception e) when (e is IOException or ObjectDisposedException)
            {
                left = 0; // stderr is gone: project code must not crash because of it
            }
        }
    }
}

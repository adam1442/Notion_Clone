namespace XamlPreviewHost.Util;

/// <summary>Bounded stderr logger. stdout is reserved for framed protocol messages and is never written here.</summary>
internal static class Log
{
    private const int MaxBytes = 256 * 1024;
    private static readonly object Gate = new();
    private static int written;
    private static bool truncated;

    public static void Write(string message)
    {
        try
        {
            lock (Gate)
            {
                if (truncated) return;
                string line = DateTime.Now.ToString("HH:mm:ss.fff") + " " + message;
                if (line.Length > 4000) line = line.Substring(0, 4000) + "…";
                written += line.Length + 1;
                if (written > MaxBytes)
                {
                    truncated = true;
                    line = "[log truncated: " + MaxBytes + " bytes reached]";
                }
                Console.Error.WriteLine(line);
            }
        }
        catch
        {
            // stderr may not exist (WinExe without redirection) - logging must never throw.
        }
    }
}

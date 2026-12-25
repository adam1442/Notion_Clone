using System.Diagnostics;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core;

/// <summary>Diagnostics log: stderr plus a small ring buffer that the IDE can read with `host.log`. Never stdout.</summary>
public sealed class HostLog(TextWriter? mirror = null, int capacity = 500)
{
    private readonly Queue<LogLine> _lines = new();
    private readonly Stopwatch _clock = Stopwatch.StartNew();
    private long _dropped;

    public void Info(string message) => Add("info", message);
    public void Warn(string message) => Add("warn", message);
    public void Error(string message) => Add("error", message);

    private void Add(string level, string message)
    {
        if (message.Length > 1000) message = message[..1000] + "…";
        lock (_lines)
        {
            _lines.Enqueue(new LogLine(_clock.ElapsedMilliseconds, level, message));
            while (_lines.Count > capacity)
            {
                _lines.Dequeue();
                _dropped++;
            }
        }
        try { mirror?.WriteLine($"[{level}] {message}"); }
        catch (IOException) { /* the IDE is gone */ }
    }

    /// <summary>The newest <paramref name="limit"/> lines, oldest first.</summary>
    public HostLogResult Read(int limit)
    {
        lock (_lines) return new HostLogResult(_lines.TakeLast(Math.Clamp(limit, 0, capacity)).ToArray(), _dropped);
    }
}

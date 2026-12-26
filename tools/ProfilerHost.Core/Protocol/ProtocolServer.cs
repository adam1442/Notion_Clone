using System.Collections.Concurrent;
using System.Text.Json;

namespace ProfilerHost.Core.Protocol;

public delegate Task<object> RequestHandler(JsonElement? parameters, CancellationToken ct);

/// <summary>
/// JSON-lines server. One reader; every request runs on the thread pool with its own cancellation token so that
/// `cancel` and `shutdown` are answered while long work is running; writes are serialised.
/// </summary>
public sealed class ProtocolServer(Stream input, Stream output, HostLog log)
{
    private const int MaxInFlight = 16;

    private static readonly AsyncLocal<long> RequestId = new();

    /// <summary>The id of the request whose handler is running (for progress events).</summary>
    public static long CurrentRequestId => RequestId.Value;

    private readonly Dictionary<string, RequestHandler> _handlers = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<long, (CancellationTokenSource Cts, Task Task)> _running = new();
    private readonly SemaphoreSlim _writeLock = new(1, 1);

    private readonly List<Func<Task>> _shutdown = [];
    private long _lastActivity = Environment.TickCount64;
    private Func<bool> _busy = () => false;

    /// <summary>Extra "still working" signal for the idle watchdog (a live subscription, a recording between requests).</summary>
    public void BusyWhen(Func<bool> busy) => _busy = busy;

    /// <summary>How long nothing has happened: zero while a request runs or <see cref="BusyWhen"/> says so.</summary>
    public TimeSpan IdleFor()
    {
        if (!_running.IsEmpty || _busy()) Touch();
        return TimeSpan.FromMilliseconds(Environment.TickCount64 - Interlocked.Read(ref _lastActivity));
    }

    private void Touch() => Interlocked.Exchange(ref _lastActivity, Environment.TickCount64);

    /// <summary>Runs after the last request ended, before <see cref="RunAsync"/> returns.</summary>
    public void OnShutdown(Func<Task> hook) => _shutdown.Add(hook);

    public void Register(string type, RequestHandler handler) => _handlers[type] = handler;

    public Task EmitAsync(string @event, object data) => WriteAsync(new EventEnvelope(ProtocolInfo.Version, @event, data), null);

    /// <summary>Runs until stdin ends or `shutdown` arrives. Outstanding work is cancelled before returning.</summary>
    public async Task RunAsync(CancellationToken ct = default)
    {
        var reader = new LineReader(input);
        while (!ct.IsCancellationRequested)
        {
            // A console stdin read cannot always be cancelled (Windows), so the stop signal is raced against it.
            LineStatus status;
            byte[] line;
            try { (status, line) = await reader.ReadAsync(ct).WaitAsync(ct).ConfigureAwait(false); }
            catch (OperationCanceledException) { break; }
            Touch();
            if (status == LineStatus.EndOfStream) break;
            if (status == LineStatus.TooLong)
            {
                await ReplyErrorAsync(null, "E_TOO_LARGE", "A request line was longer than 1 MB and was ignored.").ConfigureAwait(false);
                continue;
            }
            if (line.Length == 0) continue;
            if (!await DispatchAsync(line).ConfigureAwait(false)) break;
        }

        var pending = _running.Values.ToArray();
        foreach (var r in pending) TryCancel(r.Cts);
        await Task.WhenAny(Task.WhenAll(pending.Select(r => r.Task)), Task.Delay(2000, CancellationToken.None)).ConfigureAwait(false);
        foreach (var hook in _shutdown)
        {
            try { await hook().ConfigureAwait(false); }
            catch (Exception e) { log.Warn("shutdown: " + e.Message); }
        }
    }

    /// <returns>false when the server must stop.</returns>
    private async Task<bool> DispatchAsync(byte[] line)
    {
        RequestEnvelope? request;
        try
        {
            request = JsonSerializer.Deserialize<RequestEnvelope>(line, Json.Options);
        }
        catch (JsonException e)
        {
            log.Warn($"malformed request line ({line.Length} bytes): {e.Message}");
            await ReplyErrorAsync(null, "E_BAD_REQUEST", "The request is not valid JSON.").ConfigureAwait(false);
            return true;
        }

        if (request is null || request.Id <= 0 || string.IsNullOrEmpty(request.Type))
        {
            await ReplyErrorAsync(null, "E_BAD_REQUEST", "A request needs a positive `id` and a `type`.").ConfigureAwait(false);
            return true;
        }
        if (request.V != ProtocolInfo.Version)
        {
            await ReplyErrorAsync(request.Id, "E_PROTOCOL_VERSION", $"Protocol version {request.V} is not supported (this host speaks {ProtocolInfo.Version}).").ConfigureAwait(false);
            return true;
        }

        switch (request.Type)
        {
            case "shutdown":
                await ReplyAsync(request.Id, new EmptyResult()).ConfigureAwait(false);
                return false;
            case "cancel":
                await CancelAsync(request).ConfigureAwait(false);
                return true;
        }

        if (!_handlers.TryGetValue(request.Type, out var handler))
        {
            var planned = ProtocolInfo.Planned.Contains(request.Type);
            await ReplyErrorAsync(request.Id, planned ? "E_NOT_IMPLEMENTED" : "E_UNKNOWN_TYPE",
                planned ? $"`{request.Type}` is not implemented yet." : "Unknown request type.").ConfigureAwait(false);
            return true;
        }
        if (_running.Count >= MaxInFlight)
        {
            await ReplyErrorAsync(request.Id, "E_BUSY", "Too many requests are running.").ConfigureAwait(false);
            return true;
        }

        var cts = new CancellationTokenSource();
        var gate = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var task = Task.Run(async () =>
        {
            await gate.Task.ConfigureAwait(false); // registered in _running before it can finish
            await HandleAsync(request, handler, cts.Token).ConfigureAwait(false);
        });
        if (!_running.TryAdd(request.Id, (cts, task)))
        {
            cts.Cancel();
            gate.SetCanceled();
            await ReplyErrorAsync(request.Id, "E_BAD_REQUEST", "A request with this id is already running.").ConfigureAwait(false);
            return true;
        }
        gate.SetResult();
        return true;
    }

    private async Task HandleAsync(RequestEnvelope request, RequestHandler handler, CancellationToken ct)
    {
        object? result = null;
        ErrorInfo? error = null;
        RequestId.Value = request.Id;
        try
        {
            result = await handler(request.Params, ct).ConfigureAwait(false);
            ct.ThrowIfCancellationRequested();
        }
        catch (OperationCanceledException) { error = ErrorCatalog.Create("E_CANCELLED", "Cancelled."); }
        catch (ProtocolException e) { error = ErrorCatalog.Create(e.Code, e.Message); }
        catch (JsonException e) { error = ErrorCatalog.Create("E_BAD_REQUEST", "Invalid parameters: " + e.Message); }
        catch (Exception e)
        {
            log.Error($"{request.Type} failed: {e}");
            error = ErrorCatalog.Create("E_INTERNAL", e.Message);
        }

        if (_running.TryRemove(request.Id, out var entry)) entry.Cts.Dispose();
        try
        {
            await WriteAsync(new ResponseEnvelope(ProtocolInfo.Version, request.Id, error is null, error is null ? result : null, error), request.Id).ConfigureAwait(false);
        }
        catch (IOException e) { log.Warn("could not write a response: " + e.Message); }
    }

    private Task CancelAsync(RequestEnvelope request)
    {
        long target = 0;
        if (request.Params is { ValueKind: JsonValueKind.Object } p && p.TryGetProperty("targetId", out var t) && t.ValueKind == JsonValueKind.Number)
            t.TryGetInt64(out target);
        var found = _running.TryGetValue(target, out var running);
        if (found) TryCancel(running.Cts);
        return ReplyAsync(request.Id, new CancelResult(found));
    }

    private static void TryCancel(CancellationTokenSource cts)
    {
        try { cts.Cancel(); }
        catch (ObjectDisposedException) { /* finished meanwhile */ }
    }

    private Task ReplyAsync(long id, object result) => WriteAsync(new ResponseEnvelope(ProtocolInfo.Version, id, true, result, null), id);

    private Task ReplyErrorAsync(long? id, string code, string message) =>
        WriteAsync(new ResponseEnvelope(ProtocolInfo.Version, id, false, null, ErrorCatalog.Create(code, message)), id);

    private async Task WriteAsync(object envelope, long? id)
    {
        var bytes = JsonSerializer.SerializeToUtf8Bytes(envelope, envelope.GetType(), Json.Options);
        if (bytes.Length > ProtocolInfo.MaxLineBytes)
        {
            log.Error($"message of {bytes.Length} bytes exceeds the line limit (request {id})");
            if (id is null) return; // oversized events are dropped
            bytes = JsonSerializer.SerializeToUtf8Bytes(
                new ResponseEnvelope(ProtocolInfo.Version, id, false, null, ErrorCatalog.Create("E_TOO_LARGE", "The response was larger than 1 MB.")), Json.Options);
        }
        await _writeLock.WaitAsync().ConfigureAwait(false);
        try
        {
            await output.WriteAsync(bytes).ConfigureAwait(false);
            output.WriteByte((byte)'\n');
            await output.FlushAsync().ConfigureAwait(false);
        }
        finally { _writeLock.Release(); }
    }
}

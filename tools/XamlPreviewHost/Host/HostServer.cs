using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Threading;
using XamlPreviewHost.Protocol;
using XamlPreviewHost.Rendering;
using XamlPreviewHost.Util;

namespace XamlPreviewHost.Host;

/// <summary>
/// stdin reader thread -> request queue -> WPF dispatcher (STA) processes one request at a time.
/// * A newer render/hitTest request cancels queued (not yet started) older render/hitTest requests.
/// * Each render has a watchdog (default 10 s): on timeout an error with restart:true is returned and, if the
///   dispatcher is still stuck 1.5 s later, the process exits (a hung STA cannot be recovered).
/// * Memory guard (Util/MemoryGuard.cs): restart:true when the working set grew too far over its value after the first render.
/// </summary>
internal sealed class HostServer
{
    private sealed class Inflight
    {
        public long Id;
        public string? SessionId;
        public int Answered;
        public volatile bool Done;
    }

    private readonly Application app;
    private readonly Stream input;
    private readonly Stream output;
    private readonly object gate = new();
    private readonly object writeLock = new();
    private readonly LinkedList<Request> queue = new();
    private readonly Renderer renderer;
    private bool busy;
    private readonly MemoryGuard memory = new();
    private Request? current;
    private long cancelFlagId = -1;
    private readonly FontCatalog fonts = new();

    public HostServer(Application app, Stream input, Stream output)
    {
        this.app = app;
        this.input = new BufferedStream(input, 64 * 1024);
        this.output = output;
        renderer = new Renderer(fonts);
    }

    public void Start()
    {
        var t = new Thread(ReaderLoop) { IsBackground = true, Name = "xp-stdin" };
        t.Start();
    }

    // ---------------------------------------------------------------- reader thread

    private void ReaderLoop()
    {
        try
        {
            while (true)
            {
                byte[]? frame = Framing.ReadFrame(input);
                if (frame == null) break;

                Request? req;
                try
                {
                    req = Json.ParseRequest(frame);
                }
                catch (Exception e)
                {
                    Send(new Response { Type = "error", Ok = false, Error = new ErrorDto("argument", "Invalid JSON request: " + e.Message) });
                    continue;
                }
                if (req == null)
                {
                    Send(new Response { Type = "error", Ok = false, Error = new ErrorDto("argument", "Empty request.") });
                    continue;
                }

                string type = (req.Type ?? "").ToLowerInvariant();
                switch (type)
                {
                    case "hello":
                        Send(Hello(req));
                        break;
                    case "shutdown":
                        renderer.DeleteTempFiles();
                        Send(new Response { Type = "shutdown", Id = req.Id, Ok = true });
                        RequestExit();
                        return;
                    case "render":
                    case "hittest":
                    case "listfonts":
                    case "selfdiagnostics":
                    case "closesession":
                        Enqueue(req, type);
                        break;
                    case "cancel":
                        Cancel(req);
                        break;
                    default:
                        Send(new Response
                        {
                            Type = req.Type ?? "error", Id = req.Id, Ok = false,
                            Error = new ErrorDto("argument", "Unknown request type '" + req.Type + "'."),
                        });
                        break;
                }
            }
        }
        catch (Exception e)
        {
            Log.Write("reader ended: " + e.Message);
        }
        RequestExit();
    }

    private static string Canonical(string lower) => lower switch
    {
        "hittest" => "hitTest",
        "listfonts" => "listFonts",
        "selfdiagnostics" => "selfDiagnostics",
        "closesession" => "closeSession",
        _ => "render",
    };

    private static bool SameSession(Request a, Request b) => string.Equals(a.SessionId ?? "", b.SessionId ?? "", StringComparison.Ordinal);

    private static bool IsBackground(Request r) => string.Equals(r.Priority, "background", StringComparison.OrdinalIgnoreCase);

    private static Response Cancelled(Request c) => new()
    {
        Type = c.Type, Id = c.Id, Ok = false, Cancelled = true, SessionId = c.SessionId,
        Error = new ErrorDto("cancelled", "Superseded by a newer request."),
    };

    private void Enqueue(Request req, string normalizedType)
    {
        req.Type = Canonical(normalizedType);
        var cancelled = new List<Request>();
        lock (gate)
        {
            // newest wins, per kind AND per session: a new render replaces queued renders of the same session (v1: the implicit session),
            // a new hitTest replaces queued hitTests of the same session. Other message kinds are never replaced.
            if (req.Type is "render" or "hitTest")
            {
                for (var node = queue.First; node != null;)
                {
                    var next = node.Next;
                    if (node.Value.Type == req.Type && SameSession(node.Value, req))
                    {
                        cancelled.Add(node.Value);
                        queue.Remove(node);
                    }
                    node = next;
                }
            }
            if (IsBackground(req)) queue.AddLast(req);
            else
            {
                var n = queue.First;
                while (n != null && !IsBackground(n.Value)) n = n.Next; // active requests go before queued background work
                if (n == null) queue.AddLast(req);
                else queue.AddBefore(n, req);
            }
        }
        foreach (var c in cancelled) Send(Cancelled(c));
        app.Dispatcher.BeginInvoke(DispatcherPriority.Normal, new Action(Drain));
    }

    /// <summary>cancel {targetId?} / {sessionId?}: queued requests are answered "cancelled" at once; the running render stops at its next checkpoint.</summary>
    private void Cancel(Request req)
    {
        var removed = new List<Request>();
        int running = 0;
        lock (gate)
        {
            for (var node = queue.First; node != null;)
            {
                var next = node.Next;
                var q = node.Value;
                bool hit = req.TargetId.HasValue ? q.Id == req.TargetId.Value : req.SessionId != null && SameSession(q, req) && q.Type is "render" or "hitTest";
                if (hit)
                {
                    removed.Add(q);
                    queue.Remove(node);
                }
                node = next;
            }
            var r = current;
            if (r != null && (req.TargetId.HasValue ? r.Id == req.TargetId.Value : req.SessionId != null && SameSession(r, req) && r.Type == "render"))
            {
                cancelFlagId = r.Id;
                running = 1;
            }
        }
        foreach (var c in removed) Send(Cancelled(c));
        Send(new Response
        {
            Type = "cancel", Id = req.Id, Ok = true, SessionId = req.SessionId,
            Hint = removed.Count + " queued and " + running + " running request(s) cancelled",
        });
    }

    private void RequestExit()
    {
        try
        {
            app.Dispatcher.BeginInvoke(DispatcherPriority.Send, new Action(() =>
            {
                try { renderer.Dispose(); } catch { /* shutting down */ }
                app.Shutdown(0);
            }));
        }
        catch
        {
            Environment.Exit(0);
        }
    }

    // ---------------------------------------------------------------- dispatcher thread

    private void Drain()
    {
        lock (gate)
        {
            if (busy) return; // re-entered from a nested dispatcher pump during a render
            busy = true;
        }
        try
        {
            while (true)
            {
                Request req;
                lock (gate)
                {
                    if (queue.Count == 0)
                    {
                        busy = false;
                        return;
                    }
                    req = queue.First!.Value;
                    queue.RemoveFirst();
                }
                Process(req);
            }
        }
        catch (Exception e)
        {
            Log.Write("drain failed: " + e);
            lock (gate) busy = false;
        }
    }

    private bool IsStale(Request running)
    {
        lock (gate)
        {
            if (cancelFlagId == running.Id) return true;
            foreach (var q in queue)
                if (q.Type == "render" && SameSession(q, running)) return true; // only a NEWER RENDER OF THE SAME SESSION makes the running one obsolete
            return false;
        }
    }

    private void Process(Request req)
    {
        lock (gate) current = req;
        try
        {
            ProcessCore(req);
        }
        finally
        {
            lock (gate)
            {
                current = null;
                if (cancelFlagId == req.Id) cancelFlagId = -1;
            }
        }
    }

    private static ErrorDto FromException(string kind, Exception e) => new(kind, e.GetType().Name + ": " + e.Message)
    {
        ExceptionType = e.GetType().FullName,
        Detail = XamlLoader.Chain(e),
    };

    private void ProcessCore(Request req)
    {
        switch (req.Type)
        {
            case "hitTest":
            {
                Response hit;
                try { hit = renderer.HitTest(req); }
                catch (Exception e) { hit = new Response { Type = "hitTest", Id = req.Id, Ok = false, Error = FromException("internal", e) }; }
                hit.SessionId ??= req.SessionId;
                Send(hit);
                return;
            }
            case "listFonts":
            {
                Response r;
                try { r = fonts.List(req); }
                catch (Exception e) { r = new Response { Type = "listFonts", Id = req.Id, Ok = false, Error = FromException("font", e) }; }
                r.SessionId ??= req.SessionId;
                Send(r);
                return;
            }
            case "selfDiagnostics":
            {
                Response r;
                try { r = Diagnostics.Run(req, fonts); }
                catch (Exception e) { r = new Response { Type = "selfDiagnostics", Id = req.Id, Ok = false, Error = FromException("host", e) }; }
                r.SessionId ??= req.SessionId;
                Send(r);
                return;
            }
            case "closeSession":
            {
                bool had = false;
                try { had = renderer.CloseSession(req.SessionId); }
                catch (Exception e) { Log.Write("closeSession failed: " + e.Message); }
                Send(new Response { Type = "closeSession", Id = req.Id, Ok = true, SessionId = req.SessionId, SessionCount = renderer.SessionCount, Hint = had ? "closed" : "unknown session" });
                return;
            }
        }

        var opt = req.Options ?? new RenderOptions();
        var inflight = new Inflight { Id = req.Id, SessionId = req.SessionId };
        int timeoutMs = Math.Clamp(opt.TimeoutMs ?? 10_000, 1_000, 120_000);

        Response resp;
        using (new System.Threading.Timer(_ => OnTimeout(inflight), null, timeoutMs, Timeout.Infinite))
        {
            try
            {
                resp = renderer.Render(req, () => IsStale(req));
            }
            catch (Exception e)
            {
                Log.Write("render crashed: " + e);
                resp = new Response { Type = "render", Id = req.Id, Ok = false, Error = FromException("internal", e) };
            }
            finally
            {
                inflight.Done = true;
            }
        }

        resp.SessionId ??= req.SessionId;
        resp.SessionCount = renderer.SessionCount;
        ApplyMemoryGuard(resp, opt);
        if (resp.Restart == true) InlinePicture(resp); // the editor stops us at once, which deletes the temp files
        if (Interlocked.Exchange(ref inflight.Answered, 1) == 0) Send(resp);
    }

    private void ApplyMemoryGuard(Response resp, RenderOptions opt)
    {
        long ws = 0;
        try
        {
            using var p = Process_Current();
            ws = p.WorkingSet64 / (1024 * 1024);
        }
        catch { /* ignore */ }
        if (memory.NeedsCollect(ws))
        {
            try
            {
                GC.Collect();
                GC.WaitForPendingFinalizers();
                GC.Collect();
                using var p = Process_Current();
                ws = p.WorkingSet64 / (1024 * 1024);
            }
            catch { /* keep the first reading */ }
        }
        resp.WorkingSetMb = ws;

        if (memory.Check(ws, opt.RestartWorkingSetMb, opt.RestartAfterRenders) is { } hint)
        {
            resp.Restart = true;
            resp.Hint = hint;
        }
    }

    private static void InlinePicture(Response resp)
    {
        if (resp.PngPath == null) return;
        try
        {
            resp.PngBase64 = Convert.ToBase64String(File.ReadAllBytes(resp.PngPath));
            resp.PngPath = null;
        }
        catch (Exception e) { Log.Write("could not inline the picture: " + e.Message); }
    }

    private static Process Process_Current() => System.Diagnostics.Process.GetCurrentProcess();

    private void OnTimeout(Inflight inflight)
    {
        if (inflight.Done) return;
        var resp = new Response
        {
            Type = "render", Id = inflight.Id, Ok = false, Restart = true, SessionId = inflight.SessionId,
            Hint = "restart: render exceeded the time limit",
            Error = new ErrorDto("timeout", "Rendering took too long and was abandoned."),
        };
        if (Interlocked.Exchange(ref inflight.Answered, 1) == 0) Send(resp);
        var killer = new Thread(() =>
        {
            Thread.Sleep(1500);
            if (!inflight.Done)
            {
                Log.Write("dispatcher is stuck - exiting");
                Environment.Exit(4);
            }
        }) { IsBackground = true, Name = "xp-watchdog" };
        killer.Start();
    }

    // ---------------------------------------------------------------- output

    /// <summary>v1 clients send no "protocol" and require protocol == 1 in the answer; v2 clients announce 2 and get the v2 capability list.</summary>
    private Response Hello(Request req)
    {
        int proto = Math.Clamp(req.Protocol ?? 1, 1, 2);
        long ws = 0;
        try { using var p = Process_Current(); ws = p.WorkingSet64 / (1024 * 1024); } catch { /* ignore */ }
        return new Response
        {
            Type = "hello", Id = req.Id, Ok = true,
            Version = typeof(HostServer).Assembly.GetName().Version?.ToString(3) ?? "1.0.0",
            Runtime = RuntimeInformation.FrameworkDescription,
            WpfVersion = typeof(Window).Assembly.GetName().Version?.ToString() ?? "?",
            Protocol = proto,
            Pid = Environment.ProcessId,
            MinProtocol = 1,
            WpfMajor = RuntimeFacts.WpfMajor,
            ProcessArch = RuntimeFacts.ProcessArch,
            WorkingSetMb = ws,
            Capabilities = proto >= 2
                ? new List<string> { "sessions", "cancel", "priority", "listFonts", "diagnostics", "themeMode", "gridShorthandPolyfill", "errorDetail", "viewOverrides" }
                : null,
        };
    }

    private void Send(Response r)
    {
        try
        {
            byte[] payload = Json.Serialize(r);
            lock (writeLock) Framing.WriteFrame(output, payload);
        }
        catch (Exception e)
        {
            Log.Write("send failed: " + e.Message);
        }
    }
}

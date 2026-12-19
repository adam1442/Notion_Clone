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
/// * Memory guard: after N renders or when the working set exceeds a limit the response carries restart:true.
/// </summary>
internal sealed class HostServer
{
    private sealed class Inflight
    {
        public long Id;
        public int Answered;
        public volatile bool Done;
    }

    private readonly Application app;
    private readonly Stream input;
    private readonly Stream output;
    private readonly object gate = new();
    private readonly object writeLock = new();
    private readonly LinkedList<Request> queue = new();
    private readonly Renderer renderer = new();
    private bool busy;
    private int renderCount;

    public HostServer(Application app, Stream input, Stream output)
    {
        this.app = app;
        this.input = new BufferedStream(input, 64 * 1024);
        this.output = output;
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
                        Send(new Response { Type = "shutdown", Id = req.Id, Ok = true });
                        RequestExit();
                        return;
                    case "render":
                    case "hittest":
                        Enqueue(req, type);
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

    private void Enqueue(Request req, string normalizedType)
    {
        req.Type = normalizedType == "hittest" ? "hitTest" : "render";
        var cancelled = new List<Request>();
        lock (gate)
        {
            // newest wins, per kind: a new render replaces queued renders, a new hitTest replaces queued hitTests
            for (var node = queue.First; node != null;)
            {
                var next = node.Next;
                if (node.Value.Type == req.Type)
                {
                    cancelled.Add(node.Value);
                    queue.Remove(node);
                }
                node = next;
            }
            queue.AddLast(req);
        }
        foreach (var c in cancelled)
        {
            Send(new Response
            {
                Type = c.Type, Id = c.Id, Ok = false, Cancelled = true,
                Error = new ErrorDto("cancelled", "Superseded by a newer request."),
            });
        }
        app.Dispatcher.BeginInvoke(DispatcherPriority.Normal, new Action(Drain));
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

    private bool IsStale()
    {
        lock (gate)
        {
            foreach (var q in queue)
                if (q.Type == "render") return true; // only a NEWER RENDER makes the running one obsolete
            return false;
        }
    }

    private void Process(Request req)
    {
        if (req.Type == "hitTest")
        {
            Response hit;
            try { hit = renderer.HitTest(req); }
            catch (Exception e)
            {
                hit = new Response { Type = "hitTest", Id = req.Id, Ok = false, Error = new ErrorDto("internal", e.Message) };
            }
            Send(hit);
            return;
        }

        var opt = req.Options ?? new RenderOptions();
        var inflight = new Inflight { Id = req.Id };
        int timeoutMs = Math.Clamp(opt.TimeoutMs ?? 10_000, 1_000, 120_000);

        Response resp;
        using (new System.Threading.Timer(_ => OnTimeout(inflight), null, timeoutMs, Timeout.Infinite))
        {
            try
            {
                resp = renderer.Render(req, IsStale);
            }
            catch (Exception e)
            {
                Log.Write("render crashed: " + e);
                resp = new Response { Type = "render", Id = req.Id, Ok = false, Error = new ErrorDto("internal", e.GetType().Name + ": " + e.Message) };
            }
            finally
            {
                inflight.Done = true;
            }
        }

        ApplyMemoryGuard(resp, opt);
        if (Interlocked.Exchange(ref inflight.Answered, 1) == 0) Send(resp);
    }

    private void ApplyMemoryGuard(Response resp, RenderOptions opt)
    {
        renderCount++;
        int maxRenders = Math.Max(5, opt.RestartAfterRenders ?? 150);
        long maxWs = (long)Math.Max(128, opt.RestartWorkingSetMb ?? 700) * 1024 * 1024;
        long ws = 0;
        try
        {
            using var p = Process_Current();
            ws = p.WorkingSet64;
        }
        catch { /* ignore */ }

        if (renderCount >= maxRenders)
        {
            resp.Restart = true;
            resp.Hint = "restart: " + renderCount + " renders since start";
        }
        else if (ws > maxWs)
        {
            resp.Restart = true;
            resp.Hint = "restart: working set " + (ws / (1024 * 1024)) + " MB";
        }
    }

    private static Process Process_Current() => System.Diagnostics.Process.GetCurrentProcess();

    private void OnTimeout(Inflight inflight)
    {
        if (inflight.Done) return;
        var resp = new Response
        {
            Type = "render", Id = inflight.Id, Ok = false, Restart = true,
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

    private Response Hello(Request req)
    {
        return new Response
        {
            Type = "hello", Id = req.Id, Ok = true,
            Version = typeof(HostServer).Assembly.GetName().Version?.ToString(3) ?? "1.0.0",
            Runtime = RuntimeInformation.FrameworkDescription,
            WpfVersion = typeof(Window).Assembly.GetName().Version?.ToString() ?? "?",
            Protocol = 1,
            Pid = Environment.ProcessId,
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

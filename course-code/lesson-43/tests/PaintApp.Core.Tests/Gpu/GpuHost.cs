using OpenTK.Graphics.OpenGL4;
using OpenTK.Windowing.Common;
using OpenTK.Windowing.Desktop;
using OpenTK.Windowing.GraphicsLibraryFramework;

namespace PaintApp.Core.Tests.Gpu;

/// <summary>
/// One dedicated thread that owns a hidden OpenGL 3.3 core context (lesson 38). A GL context belongs to ONE thread, and xunit runs tests on a pool,
/// so every GPU test sends its work here with <see cref="Run{T}"/>. When no context can be created (no display, no driver) <see cref="Available"/> is false and
/// <see cref="GpuFactAttribute"/> turns the tests into SKIPPED, never into green: "skipped" is the honest word for "not run".
/// Set PAINTAPP_GPU_TESTS=0 to disable on purpose. On Linux run under <c>xvfb-run -a</c> (Mesa llvmpipe: a software rasterizer).
/// </summary>
public static class GpuHost
{
    private static readonly Lazy<Host?> Instance = new(Host.TryCreate);

    public static bool Available => Instance.Value is not null;

    /// <summary>GL_RENDERER / GL_VERSION of the context, or the reason there is none.</summary>
    public static string Description => Instance.Value?.Description ?? Host.Failure ?? "not created";

    public static T Run<T>(Func<T> work)
    {
        Host host = Instance.Value ?? throw new InvalidOperationException("No OpenGL context: " + Description);
        return host.Run(work);
    }

    public static void Run(Action work) => Run(() =>
    {
        work();
        return 0;
    });

    private sealed class Host
    {
        private readonly System.Collections.Concurrent.BlockingCollection<Action> _queue = [];

        public string Description { get; private set; } = "";

        public static string? Failure { get; private set; }

        public static Host? TryCreate()
        {
            if (Environment.GetEnvironmentVariable("PAINTAPP_GPU_TESTS") == "0")
            {
                Failure = "disabled by PAINTAPP_GPU_TESTS=0";
                return null;
            }

            var host = new Host();
            using var ready = new ManualResetEventSlim();
            string? error = null;
            var thread = new Thread(() =>
            {
                try
                {
                    GLFWProvider.CheckForMainThread = false;
                    var window = new NativeWindow(new NativeWindowSettings
                    {
                        StartVisible = false,
                        ClientSize = new OpenTK.Mathematics.Vector2i(64, 64),
                        APIVersion = new Version(3, 3),
                        Profile = ContextProfile.Core,
                        Flags = ContextFlags.ForwardCompatible,
                    });
                    window.MakeCurrent();
                    GL.LoadBindings(new GLFWBindingsContext());
                    host.Description = $"{GL.GetString(StringName.Renderer)} / OpenGL {GL.GetString(StringName.Version)}";
                }
                catch (Exception e)
                {
                    error = $"{e.GetType().Name}: {e.Message}";
                }
                finally
                {
                    ready.Set();
                }

                if (error is not null) return;
                foreach (Action work in host._queue.GetConsumingEnumerable()) work();
            })
            { IsBackground = true, Name = "GL host" };
            thread.Start();
            ready.Wait();
            Failure = error;
            return error is null ? host : null;
        }

        public T Run<T>(Func<T> work)
        {
            T result = default!;
            Exception? failure = null;
            using var done = new ManualResetEventSlim();
            _queue.Add(() =>
            {
                try
                {
                    result = work();
                }
                catch (Exception e)
                {
                    failure = e;
                }
                finally
                {
                    done.Set();
                }
            });
            done.Wait();
            if (failure is not null) throw new AggregateException("GPU work failed", failure);
            return result;
        }
    }
}

/// <summary>A [Fact] that is reported as SKIPPED (not passed) when no OpenGL context exists on this machine.</summary>
public sealed class GpuFactAttribute : FactAttribute
{
    public GpuFactAttribute()
    {
        if (!GpuHost.Available) Skip = "No OpenGL 3.3 context (" + GpuHost.Description + "). Use xvfb-run on Linux or run on Windows.";
    }
}

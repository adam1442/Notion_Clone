using System.Diagnostics;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Gpu;

namespace PaintApp.Rendering.Diagnostics;

/// <summary>
/// The GPU self-checks (lessons 38-40). Each check draws something on the GPU, computes the same thing with the CPU reference of Core, and
/// compares with <see cref="ImageDiff"/>. They are used by the unit tests (run on a headless Mesa/llvmpipe context in the lesson's lab: a SOFTWARE
/// rasterizer, not a real GPU) and by the app's Help ▸ GPU lab (real GPU on the user's machine). Lessons 39 and 40 add their checks in their own files
/// through the two partial methods below, so a new lesson does not edit this file.
/// </summary>
public static partial class GpuChecks
{
    public static IReadOnlyList<GpuCheck> All()
    {
        var checks = new List<GpuCheck>
        {
            new("ping-pong box blur (6 passes)", "38", PingPongBlur),
            new("PBO read-back ring (order, content, skipped frames)", "38", PboRing),
            new("tile atlas (LRU upload, evict, invalidate)", "38", Atlas),
            new("render-target pool (reuse, trim)", "38", Pool),
        };
        AddCompositionChecks(checks);
        AddTransformChecks(checks);
        return checks;
    }

    static partial void AddCompositionChecks(List<GpuCheck> checks);

    static partial void AddTransformChecks(List<GpuCheck> checks);

    public static IReadOnlyList<GpuCheckResult> RunAll() => [.. All().Select(Execute)];

    /// <summary>Runs one check, turning an exception or a pending GL error into a FAIL line (a check never crashes the lab).</summary>
    public static GpuCheckResult Execute(GpuCheck check)
    {
        try
        {
            while (GL.GetError() != ErrorCode.NoError)
            {
            }

            GpuCheckResult result = check.Run();
            ErrorCode error = GL.GetError();
            return error == ErrorCode.NoError ? result : result with { Passed = false, Detail = $"{result.Detail} — GL error {error}" };
        }
        catch (Exception e)
        {
            return new GpuCheckResult(check.Name, false, $"exception {e.GetType().Name}: {e.Message}");
        }
    }

    /// <summary>Seeded premultiplied RGBA8 noise (see <see cref="TestPattern.Noise"/>).</summary>
    public static byte[] Noise(int width, int height, int seed, bool opaque = false) => TestPattern.Noise(width, height, seed, opaque);

    private const string BlurFragment = """
        #version 330 core
        uniform sampler2D uSrc;
        uniform ivec2 uSize;
        out vec4 FragColor;
        void main()
        {
            ivec2 p = ivec2(gl_FragCoord.xy);
            vec4 sum = vec4(0.0);
            for (int dy = -1; dy <= 1; dy++)
                for (int dx = -1; dx <= 1; dx++)
                    sum += texelFetch(uSrc, clamp(p + ivec2(dx, dy), ivec2(0), uSize - 1), 0);
            FragColor = sum / 9.0;
        }
        """;

    /// <summary>The CPU twin of <see cref="BlurFragment"/>: 3×3 mean with clamped edges, rounded to nearest (integer: (sum + 4) / 9).</summary>
    public static byte[] BoxBlurCpu(byte[] src, int width, int height)
    {
        var dst = new byte[src.Length];
        for (int y = 0; y < height; y++)
        {
            for (int x = 0; x < width; x++)
            {
                for (int c = 0; c < 4; c++)
                {
                    int sum = 0;
                    for (int dy = -1; dy <= 1; dy++)
                        for (int dx = -1; dx <= 1; dx++)
                            sum += src[(Math.Clamp(y + dy, 0, height - 1) * width + Math.Clamp(x + dx, 0, width - 1)) * 4 + c];
                    dst[(y * width + x) * 4 + c] = (byte)((sum + 4) / 9);
                }
            }
        }

        return dst;
    }

    private static GpuCheckResult PingPongBlur()
    {
        const int w = 48, h = 40, passes = 6;
        byte[] start = Noise(w, h, 11);

        // CPU reference: the SAME PingPong class, with byte[] as the resource.
        var cpu = new PingPong<byte[]>((byte[])start.Clone(), new byte[start.Length]);
        cpu.Run(passes, (read, write, _) => BoxBlurCpu(read, w, h).CopyTo(write, 0));

        using var pair = new PingPongTarget(w, h);
        using var quad = new FullscreenQuad();
        using var shader = new ShaderProgram(FullscreenQuad.VertexSource, BlurFragment);
        GpuImage.Upload(pair.Current, start);
        for (int i = 0; i < passes; i++)
        {
            pair.Pass((texture, _) =>
            {
                shader.Use();
                shader.SetInt("uSrc", 0);
                GL.Uniform2(GL.GetUniformLocation(shader.Handle, "uSize"), w, h);
                quad.Draw();
            }, i);
        }

        byte[] gpu = GpuImage.Read(pair.Current);
        ImageDiffResult diff = ImageDiff.Compare(cpu.Read, gpu, 1);
        bool swapsOk = pair.Pair.Swaps == passes && cpu.Swaps == passes;
        return new GpuCheckResult("ping-pong box blur (6 passes)", diff.Within(1) && swapsOk, $"{diff}; swaps GPU {pair.Pair.Swaps}, CPU {cpu.Swaps}", diff.MaxDelta, gpu, w, h);
    }

    private static GpuCheckResult PboRing()
    {
        const int w = 128, h = 96, tickets = 12;
        using var target = new RenderTarget(w, h);
        using var ring = new PboReadbackRing(w, h, 3);
        var received = new List<(long Ticket, byte[] Pixels)>();

        void Drain(bool wait)
        {
            while (ring.TryCollect(out long t, out byte[] px, wait)) received.Add((t, px));
        }

        for (long t = 0; t < tickets; t++)
        {
            GpuImage.Upload(target, Noise(w, h, (int)t, opaque: true));   // frame t looks different from every other frame
            while (!ring.Request(target, t)) Drain(wait: true);            // ring full: collect (this is the stall we try to avoid) and retry
            Drain(wait: false);
        }

        while (ring.Ring.InFlight + ring.Ring.Ready > 0) Drain(wait: true);

        bool ordered = received.Count == tickets && received.Select((r, i) => r.Ticket == i).All(ok => ok);
        int worst = 0;
        foreach ((long ticket, byte[] pixels) in received)
            worst = Math.Max(worst, ImageDiff.Compare(Noise(w, h, (int)ticket, opaque: true), pixels).MaxDelta);

        var sync = Stopwatch.StartNew();
        for (int i = 0; i < 20; i++) GpuImage.Read(target);
        double syncMs = sync.Elapsed.TotalMilliseconds / 20;
        return new GpuCheckResult("PBO read-back ring (order, content, skipped frames)", ordered && worst == 0,
            $"{received.Count}/{tickets} frames in order={ordered}, worst Δ {worst}, ring skipped {ring.Ring.Skipped}, sync glReadPixels {syncMs:0.00} ms each (timing is informational)", worst);
    }

    private static byte[] TilePixels(AtlasTileKey key, int tile, int version) => Noise(tile, tile, key.X * 1000 + key.Y * 7 + version * 100003, opaque: true);

    private static GpuCheckResult Atlas()
    {
        const int tile = 16;
        using var atlas = new TileAtlas(tile, 3, 2);
        AtlasTileKey[] sequence = [new(0, 0), new(1, 0), new(2, 0), new(0, 1), new(1, 1), new(2, 1), new(0, 0), new(3, 0), new(1, 0)];
        foreach (AtlasTileKey key in sequence) atlas.Touch(key, () => TilePixels(key, tile, 0));

        var key00 = new AtlasTileKey(0, 0);
        atlas.Residency.Invalidate(key00);
        int slot = atlas.Touch(key00, () => TilePixels(key00, tile, 1));

        int worst = 0, checkedTiles = 0;
        foreach (AtlasTileKey key in sequence.Distinct())
        {
            if (!atlas.Residency.TrySlot(key, out int s)) continue;
            checkedTiles++;
            worst = Math.Max(worst, ImageDiff.Compare(TilePixels(key, tile, key == key00 ? 1 : 0), atlas.ReadSlot(s)).MaxDelta);
        }

        bool counts = atlas.Residency.Uploads == 9 && atlas.Residency.Evictions == 2 && atlas.Residency.Resident == 6 && atlas.Residency.TrySlot(key00, out int again) && again == slot;
        return new GpuCheckResult("tile atlas (LRU upload, evict, invalidate)", worst == 0 && counts && checkedTiles == 6,
            $"{checkedTiles} resident tiles read back, worst Δ {worst}, uploads {atlas.Residency.Uploads}, evictions {atlas.Residency.Evictions}", worst);
    }

    private static GpuCheckResult Pool()
    {
        using var pool = new GlTargetPool(maxIdle: 1);
        RenderTarget a = pool.Lease(32, 32);
        RenderTarget b = pool.Lease(32, 32);
        int textureOfA = a.Texture;
        pool.Return(a);
        RenderTarget c = pool.Lease(32, 32);                 // must be a's texture again
        RenderTarget d = pool.Lease(16, 16);                 // another size: a new one
        pool.Return(c);
        pool.Return(b);                                      // maxIdle = 1: one of the two idle ones is destroyed
        pool.Return(d);
        TargetPool<RenderTarget> p = pool.Pool;
        bool ok = c.Texture == textureOfA && p.Created == 3 && p.Reused == 1 && p.Destroyed == 2 && p.IdleCount == 1 && p.LeasedCount == 0;
        return new GpuCheckResult("render-target pool (reuse, trim)", ok, $"created {p.Created}, reused {p.Reused}, destroyed {p.Destroyed}, idle {p.IdleCount}, leased {p.LeasedCount}");
    }
}

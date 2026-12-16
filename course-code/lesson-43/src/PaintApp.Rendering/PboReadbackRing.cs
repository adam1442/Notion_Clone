using System.Runtime.InteropServices;
using OpenTK.Graphics.OpenGL4;
using PaintApp.Core.Gpu;

namespace PaintApp.Rendering;

/// <summary>
/// Asynchronous read-back of a render target with a ring of pixel-buffer objects (lesson 38). <see cref="Request"/> only QUEUES the copy
/// (glReadPixels into a bound GL_PIXEL_PACK_BUFFER returns at once) and puts a fence behind it; <see cref="TryCollect"/> asks the fence
/// and, when it is signaled, maps the buffer and copies the pixels out. The slot bookkeeping is the tested <see cref="ReadbackRing"/>.
/// Pixels come out top-row-first. Needs a current GL context; all calls from the thread that owns it.
/// </summary>
public sealed class PboReadbackRing : IDisposable
{
    private readonly int _width;
    private readonly int _height;
    private readonly int[] _pbo;
    private readonly IntPtr[] _fence;

    public PboReadbackRing(int width, int height, int slots = 3)
    {
        _width = width;
        _height = height;
        Ring = new ReadbackRing(slots);
        _pbo = new int[slots];
        _fence = new IntPtr[slots];
        int size = width * height * 4;
        for (int i = 0; i < slots; i++)
        {
            _pbo[i] = GL.GenBuffer();
            GL.BindBuffer(BufferTarget.PixelPackBuffer, _pbo[i]);
            GL.BufferData(BufferTarget.PixelPackBuffer, size, IntPtr.Zero, BufferUsageHint.StreamRead);
        }

        GL.BindBuffer(BufferTarget.PixelPackBuffer, 0);
    }

    public ReadbackRing Ring { get; }

    /// <summary>Queues a copy of <paramref name="source"/> as it is NOW. False when every slot is busy (the frame is skipped, see <see cref="ReadbackRing.Skipped"/>).</summary>
    public bool Request(RenderTarget source, long ticket)
    {
        int slot = Ring.Begin(ticket);
        if (slot < 0) return false;

        GL.BindFramebuffer(FramebufferTarget.ReadFramebuffer, source.Framebuffer);
        GL.PixelStore(PixelStoreParameter.PackAlignment, 1);
        GL.BindBuffer(BufferTarget.PixelPackBuffer, _pbo[slot]);
        GL.ReadPixels(0, 0, _width, _height, PixelFormat.Rgba, PixelType.UnsignedByte, IntPtr.Zero);   // offset 0 INTO the bound PBO
        GL.BindBuffer(BufferTarget.PixelPackBuffer, 0);
        _fence[slot] = GL.FenceSync(SyncCondition.SyncGpuCommandsComplete, WaitSyncFlags.None);
        GL.Flush();   // without it a fence may never be submitted to the GPU
        return true;
    }

    /// <summary>The oldest finished request, or false when it is not finished yet. <paramref name="wait"/> blocks (up to one second) for it.</summary>
    public bool TryCollect(out long ticket, out byte[] topFirst, bool wait = false)
    {
        if (wait && Ring.InFlight > 0) WaitOldest();
        Ring.Poll(slot => IsSignaled(_fence[slot], 0));
        if (!Ring.TryTake(out int slot, out ticket))
        {
            topFirst = [];
            return false;
        }

        GL.DeleteSync(_fence[slot]);
        _fence[slot] = default;
        var bottomFirst = new byte[_width * _height * 4];
        GL.BindBuffer(BufferTarget.PixelPackBuffer, _pbo[slot]);
        IntPtr mapped = GL.MapBufferRange(BufferTarget.PixelPackBuffer, IntPtr.Zero, bottomFirst.Length, MapBufferAccessMask.MapReadBit);
        if (mapped == IntPtr.Zero) throw new InvalidOperationException("glMapBufferRange failed: " + GL.GetError());
        Marshal.Copy(mapped, bottomFirst, 0, bottomFirst.Length);
        GL.UnmapBuffer(BufferTarget.PixelPackBuffer);
        GL.BindBuffer(BufferTarget.PixelPackBuffer, 0);
        Ring.Release(slot);
        topFirst = GpuImage.FlipRows(bottomFirst, _width, _height);
        return true;
    }

    private void WaitOldest()
    {
        for (int i = 0; i < _fence.Length; i++)
            if (Ring.StateOf(i) == ReadbackState.InFlight) IsSignaled(_fence[i], 1_000_000_000);
    }

    private static bool IsSignaled(IntPtr fence, long timeoutNanoseconds)
    {
        WaitSyncStatus status = GL.ClientWaitSync(fence, ClientWaitSyncFlags.SyncFlushCommandsBit, timeoutNanoseconds);
        return status is WaitSyncStatus.AlreadySignaled or WaitSyncStatus.ConditionSatisfied;
    }

    public void Dispose()
    {
        for (int i = 0; i < _pbo.Length; i++)
        {
            if (Ring.StateOf(i) == ReadbackState.InFlight || Ring.StateOf(i) == ReadbackState.Ready) GL.DeleteSync(_fence[i]);
            GL.DeleteBuffer(_pbo[i]);
        }

        Ring.Reset();
    }
}

namespace PaintApp.Core.Gpu;

public enum ReadbackState
{
    Free,
    InFlight,
    Ready,
}

/// <summary>
/// The bookkeeping of asynchronous GPU → CPU reads with N pixel-buffer objects (lesson 38; our design). A plain <c>glReadPixels</c> into memory
/// stalls the CPU until the GPU has finished everything queued before it. With a PBO the read is only queued; the CPU asks "done yet?" some frames
/// later. This class is the pure state machine: <see cref="Begin"/> takes a free slot, <see cref="Poll"/> marks finished slots Ready, <see cref="TryTake"/>
/// hands results out in the ORDER they were requested (never a newer frame before an older one), <see cref="Release"/> frees the slot.
/// When all slots are busy <see cref="Begin"/> returns -1 and the caller skips that frame instead of waiting (the choice is documented in the lesson).
/// </summary>
public sealed class ReadbackRing
{
    private readonly ReadbackState[] _state;
    private readonly long[] _ticket;
    private readonly Queue<int> _order = new();

    public ReadbackRing(int slots)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(slots, 1);
        _state = new ReadbackState[slots];
        _ticket = new long[slots];
    }

    public int Slots => _state.Length;

    public int InFlight => _state.Count(s => s == ReadbackState.InFlight);

    public int Ready => _state.Count(s => s == ReadbackState.Ready);

    public int Skipped { get; private set; }

    public ReadbackState StateOf(int slot) => _state[slot];

    /// <summary>Claims a free slot for the request <paramref name="ticket"/>; -1 when every slot is busy (counted in <see cref="Skipped"/>).</summary>
    public int Begin(long ticket)
    {
        for (int i = 0; i < _state.Length; i++)
        {
            if (_state[i] != ReadbackState.Free) continue;
            _state[i] = ReadbackState.InFlight;
            _ticket[i] = ticket;
            _order.Enqueue(i);
            return i;
        }

        Skipped++;
        return -1;
    }

    /// <summary>Asks <paramref name="isDone"/> (a fence check on the GPU) about every in-flight slot and marks the finished ones Ready.</summary>
    public void Poll(Func<int, bool> isDone)
    {
        for (int i = 0; i < _state.Length; i++)
            if (_state[i] == ReadbackState.InFlight && isDone(i)) _state[i] = ReadbackState.Ready;
    }

    /// <summary>The oldest request, if (and only if) it is Ready. A finished newer request waits behind an unfinished older one.</summary>
    public bool TryTake(out int slot, out long ticket)
    {
        if (_order.Count > 0 && _state[_order.Peek()] == ReadbackState.Ready)
        {
            slot = _order.Dequeue();
            ticket = _ticket[slot];
            return true;
        }

        slot = -1;
        ticket = -1;
        return false;
    }

    /// <summary>Gives a taken slot back. The caller has copied the pixels out.</summary>
    public void Release(int slot)
    {
        if (_state[slot] != ReadbackState.Ready || _order.Contains(slot))
            throw new InvalidOperationException($"Slot {slot} is {_state[slot]}: only a Ready slot that was taken can be released.");
        _state[slot] = ReadbackState.Free;
    }

    /// <summary>Forgets everything in flight (after the GL objects were deleted, e.g. on resize).</summary>
    public void Reset()
    {
        Array.Fill(_state, ReadbackState.Free);
        _order.Clear();
    }
}

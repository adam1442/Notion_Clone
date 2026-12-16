namespace PaintApp.Core.Gpu;

public readonly record struct AtlasTileKey(int X, int Y);

/// <summary>What <see cref="TileResidency.Request"/> decided.</summary>
public readonly record struct ResidencyResult(int Slot, bool NeedsUpload, AtlasTileKey? Evicted);

/// <summary>
/// Which tiles of a (huge, sparse) layer live in the GPU atlas texture right now (lesson 38; our design). The atlas has <c>capacity</c> slots; a tile that is
/// asked for and not resident gets a free slot, or the slot of the least recently used tile. Only that decision lives here; copying the pixels
/// is the GPU class's job (<c>TileAtlas</c>), so the policy is testable without a GPU. <see cref="Invalidate"/> marks a resident tile as stale after the CPU changed it.
/// </summary>
public sealed class TileResidency(int capacity)
{
    private readonly Dictionary<AtlasTileKey, int> _slotOf = [];
    private readonly Dictionary<AtlasTileKey, long> _lastUsed = [];
    private readonly HashSet<AtlasTileKey> _stale = [];
    private readonly Stack<int> _free = new(Enumerable.Range(0, capacity).Reverse());
    private long _clock;

    public int Capacity { get; } = capacity > 0 ? capacity : throw new ArgumentOutOfRangeException(nameof(capacity));

    public int Resident => _slotOf.Count;

    public int Uploads { get; private set; }

    public int Evictions { get; private set; }

    public bool Contains(AtlasTileKey key) => _slotOf.ContainsKey(key);

    public bool TrySlot(AtlasTileKey key, out int slot) => _slotOf.TryGetValue(key, out slot);

    public ResidencyResult Request(AtlasTileKey key)
    {
        _lastUsed[key] = ++_clock;
        if (_slotOf.TryGetValue(key, out int existing))
        {
            bool stale = _stale.Remove(key);
            if (stale) Uploads++;
            return new ResidencyResult(existing, stale, null);
        }

        AtlasTileKey? evicted = null;
        int slot;
        if (_free.Count > 0)
        {
            slot = _free.Pop();
        }
        else
        {
            AtlasTileKey victim = _slotOf.Keys.MinBy(k => _lastUsed[k]);   // least recently used; ties cannot happen because the clock is strictly increasing
            slot = _slotOf[victim];
            _slotOf.Remove(victim);
            _lastUsed.Remove(victim);
            _stale.Remove(victim);
            evicted = victim;
            Evictions++;
        }

        _slotOf[key] = slot;
        Uploads++;
        return new ResidencyResult(slot, true, evicted);
    }

    /// <summary>The CPU changed this tile: the next <see cref="Request"/> asks for an upload again. Does nothing for a tile that is not resident.</summary>
    public void Invalidate(AtlasTileKey key)
    {
        if (_slotOf.ContainsKey(key)) _stale.Add(key);
    }

    public void Clear()
    {
        _slotOf.Clear();
        _lastUsed.Clear();
        _stale.Clear();
        _free.Clear();
        for (int i = Capacity - 1; i >= 0; i--) _free.Push(i);
    }
}

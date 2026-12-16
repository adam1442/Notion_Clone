namespace PaintApp.Core.Gpu;

/// <summary>
/// A size-keyed pool of expensive resources (lesson 38; our design). Creating a framebuffer + texture is slow and fragments GPU memory, and the
/// tree compositor, smudge and blend modes need scratch targets of the canvas size over and over. <see cref="Lease"/> reuses an idle one of the same size;
/// <see cref="Return"/> keeps up to <c>maxIdle</c> of them and destroys the least recently returned beyond that. Counters make the behavior testable.
/// Not thread-safe on purpose: GL objects belong to one thread.
/// </summary>
public sealed class TargetPool<T>(Func<int, int, T> create, Action<T> destroy, int maxIdle = 8) : IDisposable where T : class
{
    private readonly List<(T Item, int Width, int Height)> _idle = [];
    private readonly Dictionary<T, (int Width, int Height)> _leased = new(ReferenceEqualityComparer.Instance);

    public int Created { get; private set; }

    public int Reused { get; private set; }

    public int Destroyed { get; private set; }

    public int IdleCount => _idle.Count;

    public int LeasedCount => _leased.Count;

    public T Lease(int width, int height)
    {
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(width);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(height);

        for (int i = _idle.Count - 1; i >= 0; i--)   // most recently returned first: its memory is the "hottest"
        {
            if (_idle[i].Width != width || _idle[i].Height != height) continue;
            T item = _idle[i].Item;
            _idle.RemoveAt(i);
            _leased[item] = (width, height);
            Reused++;
            return item;
        }

        T made = create(width, height);
        Created++;
        _leased[made] = (width, height);
        return made;
    }

    public void Return(T item)
    {
        if (!_leased.Remove(item, out (int Width, int Height) size))
            throw new InvalidOperationException("This item was not leased from this pool (or was already returned).");

        _idle.Add((item, size.Width, size.Height));
        while (_idle.Count > maxIdle)
        {
            destroy(_idle[0].Item);
            _idle.RemoveAt(0);
            Destroyed++;
        }
    }

    /// <summary>Destroys every idle item (call when the canvas size changes).</summary>
    public void Trim()
    {
        foreach ((T item, _, _) in _idle)
        {
            destroy(item);
            Destroyed++;
        }

        _idle.Clear();
    }

    /// <summary>Destroys the idle items. Items still leased are the caller's leak; their count stays visible in <see cref="LeasedCount"/>.</summary>
    public void Dispose() => Trim();
}

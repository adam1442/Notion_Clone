namespace PaintApp.Core.Brushes.Engine;

/// <summary>One step of the dab pipeline. Must be fast and must not allocate.</summary>
public interface IDabStage
{
    /// <summary>Lower runs first. Convention: 100 tip, 200 shape dynamics, 300 scatter, 400 transfer, 500 color, 600 texture, 700 dual.</summary>
    int Order { get; }

    bool Enabled { get; }

    void Apply(ref DabDraft dab, in DabContext context);
}

/// <summary>A user-facing parameter group (a panel in the UI, an entry in a preset).</summary>
public interface IBrushParameter : IDabStage
{
    string Key { get; }

    new bool Enabled { get; set; }

    IBrushParameter Clone();
}

/// <summary>Base class: Key, Enabled (default off, like the checkboxes of a brush panel) and a typed shallow Clone.</summary>
public abstract class BrushParameter<TSelf> : IBrushParameter where TSelf : BrushParameter<TSelf>
{
    public string Key => typeof(TSelf).Name;

    public virtual bool Enabled { get; set; }

    public abstract int Order { get; }

    public abstract void Apply(ref DabDraft dab, in DabContext context);

    public virtual TSelf Clone() => (TSelf)MemberwiseClone();

    IBrushParameter IBrushParameter.Clone() => Clone();
}

/// <summary>The parameter groups of one brush, keyed by concrete type. Not thread-safe: build it, then treat as read-only while strokes run.</summary>
public sealed class ParameterSet
{
    private readonly Dictionary<Type, IBrushParameter> _items = [];
    private IDabStage[]? _stages;
    private readonly Dictionary<Type, object> _capabilities = [];

    public IEnumerable<IBrushParameter> Items => _items.Values;

    /// <summary>The group of type T; a disabled default instance is created on first access.</summary>
    public T Get<T>() where T : class, IBrushParameter, new()
    {
        if (_items.TryGetValue(typeof(T), out IBrushParameter? existing)) return (T)existing;
        var created = new T();
        _items[typeof(T)] = created;
        _stages = null;
        _capabilities.Clear();
        return created;
    }

    /// <summary>The group of type T or null. Never creates (safe for the render thread).</summary>
    public T? TryGet<T>() where T : class, IBrushParameter =>
        _items.TryGetValue(typeof(T), out IBrushParameter? p) ? (T)p : null;

    /// <summary>Adds or replaces the group (keyed by its concrete type).</summary>
    public void Set(IBrushParameter parameter)
    {
        _items[parameter.GetType()] = parameter;
        _stages = null;
        _capabilities.Clear();
    }

    /// <summary>
    /// Every parameter group that also implements the capability interface T (for example <see cref="IInputFilter"/>), sorted by Key
    /// so the order is deterministic. Cached; includes disabled groups (the caller checks Enabled). Never allocates after the first call.
    /// </summary>
    public IReadOnlyList<T> With<T>() where T : class
    {
        if (_capabilities.TryGetValue(typeof(T), out object? cached)) return (T[])cached;

        T[] found = [.. _items.Values
            .Where(p => p is T)
            .OrderBy(p => p.Key, StringComparer.Ordinal)
            .Select(p => (T)(object)p)];
        _capabilities[typeof(T)] = found;
        return found;
    }

    /// <summary>Stages sorted by Order, ties broken by Key (stable and deterministic). Includes disabled ones; the pipeline skips them.</summary>
    public IReadOnlyList<IDabStage> Stages =>
        _stages ??= _items.Values
            .OrderBy(p => p.Order)
            .ThenBy(p => p.Key, StringComparer.Ordinal)
            .Cast<IDabStage>()
            .ToArray();

    public ParameterSet Clone()
    {
        var copy = new ParameterSet();
        foreach (var (type, parameter) in _items) copy._items[type] = parameter.Clone();
        return copy;
    }
}

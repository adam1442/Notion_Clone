namespace ProfilerHost.Core.Heap;

// The seam between "how we read a heap" (ClrMdSource.cs, the only file that knows ClrMD) and everything else.

public sealed record HeapFieldDef(string Name, string TypeName, KFieldKind Kind);

public sealed record HeapTypeDef(string Name, string Module, string ElementName, KTypeFlags Flags, IReadOnlyList<HeapFieldDef> Fields)
{
    /// <summary>Base class names, nearest first, without System.Object.</summary>
    public IReadOnlyList<string> Bases { get; init; } = [];
}

public readonly record struct HeapObject(ulong Address, int TypeId, ulong Size, byte Generation);

public sealed record HeapRoot(ulong Address, KRootKind Kind, int ThreadId, string Description);

/// <summary>Scratch buffer for the preview data of one object (reused for every object).</summary>
public sealed class ValueBuffer
{
    public const int MaxTextChars = 200;
    public const int MaxFields = 256;
    public const int MaxElements = 16;

    public uint Length;
    public string? Text;
    public ulong TextHash;
    /// <summary>Raw bits of primitives, or target addresses for references.</summary>
    public readonly List<ulong> Slots = [];

    public void Clear()
    {
        Length = 0;
        Text = null;
        TextHash = 0;
        Slots.Clear();
    }

    /// <summary>FNV-1a over the UTF-16 content: equal strings have equal hashes across snapshots.</summary>
    public static ulong Hash(string text)
    {
        var h = 14695981039346656037UL;
        foreach (var c in text) h = (h ^ c) * 1099511628211UL;
        return h;
    }
}

public interface IHeapCapture : IDisposable
{
    string RuntimeVersion { get; }
    /// <summary>Measured time of the call that froze the target (an upper bound of the pause).</summary>
    double PauseMs { get; }
    /// <summary>False when thread registers may be newer than the memory copy (ClrMD issue #1535).</summary>
    bool ConsistentStacks { get; }
    /// <summary>Objects or memory ranges that could not be read.</summary>
    int Unreadable { get; }
    /// <summary>Indexed by <see cref="HeapObject.TypeId"/>; complete once <see cref="Objects"/> was enumerated.</summary>
    IReadOnlyList<HeapTypeDef> Types { get; }
    /// <summary>All non-free objects in ascending address order (includes dead ones).</summary>
    IEnumerable<HeapObject> Objects();
    void References(in HeapObject obj, List<ulong> into);
    /// <returns>false when this object has no preview data.</returns>
    bool Value(in HeapObject obj, ValueBuffer into);
    IEnumerable<HeapRoot> Roots();
}

public interface IHeapSource
{
    /// <summary>"pss" or "dump".</summary>
    string Kind { get; }
    Task<IHeapCapture> CaptureAsync(int pid, string workDir, CancellationToken ct);
}

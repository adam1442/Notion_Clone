using ProfilerHost.Core.Heap;

namespace ProfilerHost.Tests;

/// <summary>A hand-made or generated heap behind the same interface as ClrMD, so the answers are known exactly.</summary>
internal sealed class SyntheticCapture : IHeapCapture
{
    private const ulong Base = 0x10000, Step = 64;

    private readonly List<HeapTypeDef> _types = [];

    public string RuntimeVersion => "10.0.0";
    public double PauseMs => 1.5;
    public bool ConsistentStacks { get; init; } = true;
    public int Unreadable => 0;
    public IReadOnlyList<HeapTypeDef> Types => _types;

    public int Count;
    public Func<int, int> TypeOf = _ => 0;
    public Func<int, int> SizeOf = _ => 24;
    public Func<int, byte> GenerationOf = _ => KGen.Gen2;
    public Func<int, IEnumerable<int>> ReferencesOf = _ => [];
    public Func<int, string?> TextOf = _ => null;
    public List<(int Object, KRootKind Kind, string Description)> RootList = [];

    public static ulong AddressOf(int i) => Base + (ulong)i * Step;
    private static int IndexOf(ulong address) => (int)((address - Base) / Step);

    public int Type(string name, string module = "App", KTypeFlags flags = KTypeFlags.None, params HeapFieldDef[] fields)
    {
        _types.Add(new HeapTypeDef(name, module, "", flags, fields));
        return _types.Count - 1;
    }

    public IEnumerable<HeapObject> Objects()
    {
        for (var i = 0; i < Count; i++) yield return new HeapObject(AddressOf(i), TypeOf(i), (ulong)SizeOf(i), GenerationOf(i));
    }

    public void References(in HeapObject obj, List<ulong> into)
    {
        foreach (var target in ReferencesOf(IndexOf(obj.Address))) into.Add(AddressOf(target));
    }

    public bool Value(in HeapObject obj, ValueBuffer into)
    {
        var i = IndexOf(obj.Address);
        if (TextOf(i) is { } text)
        {
            into.Text = text;
            into.Length = (uint)text.Length;
            into.TextHash = ValueBuffer.Hash(text);
            return true;
        }
        var fields = _types[obj.TypeId].Fields;
        if (fields.Count == 0) return false;
        var references = ReferencesOf(i).ToList();
        var next = 0;
        foreach (var f in fields)
            into.Slots.Add(f.Kind == KFieldKind.Reference ? next < references.Count ? AddressOf(references[next++]) : 0 : unchecked((ulong)(long)-i));
        return true;
    }

    public IEnumerable<HeapRoot> Roots() => RootList.Select(r => new HeapRoot(AddressOf(r.Object), r.Kind, 0, r.Description));

    public void Dispose() { }

    /// <summary>A small graph: a static list → 3 items (one self-referencing), 2 equal strings, 1 unreachable item.</summary>
    public static SyntheticCapture Small(int items = 3)
    {
        var c = new SyntheticCapture();
        var list = c.Type("App.List");
        var item = c.Type("App.Item", fields: [new HeapFieldDef("id", "System.Int32", KFieldKind.Signed), new HeapFieldDef("next", "App.Item", KFieldKind.Reference)]);
        var text = c.Type("System.String", "System.Private.CoreLib", KTypeFlags.String);
        // 0 = list, 1..items = items, then two strings, last = unreachable item
        c.Count = items + 4;
        c.TypeOf = i => i == 0 ? list : i <= items ? item : i <= items + 2 ? text : item;
        c.SizeOf = i => i == 0 ? 40 : i <= items ? 32 : i <= items + 2 ? 50 : 32;
        c.ReferencesOf = i => i == 0 ? Enumerable.Range(1, items + 2) : i == 1 ? [1] : [];
        c.TextOf = i => i == items + 1 || i == items + 2 ? "سلام world" : null;
        c.RootList = [(0, KRootKind.Static, "App.Store.items")];
        return c;
    }
}

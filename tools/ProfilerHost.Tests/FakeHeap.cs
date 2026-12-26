using ProfilerHost.Core.Heap;

namespace ProfilerHost.Tests;

/// <summary>A heap built object by object with named fields, laid out like the CLR types the rules look for.</summary>
internal sealed class FakeHeap : IHeapCapture
{
    internal sealed class Obj(int index, int type, int size)
    {
        public readonly int Index = index;
        public readonly int Type = type;
        public int Size = size;
        public readonly List<(string Name, object? Value)> Fields = [];
        public readonly List<Obj?> Elements = [];
        public string? Text;
        public ulong Address => 0x10000 + (ulong)Index * 64;

        public Obj Set(string field, object? value)
        {
            Fields.Add((field, value));
            return this;
        }
    }

    private readonly List<Obj> _objects = [];
    private readonly List<(string Name, string[] Bases, List<HeapFieldDef> Fields)> _types = [];
    public readonly List<(Obj Object, KRootKind Kind, string Description)> RootList = [];

    public static readonly string[] DelegateBases = ["System.MulticastDelegate", "System.Delegate"];
    public static readonly string[] WindowBases = ["System.Windows.Controls.ContentControl", "System.Windows.Window"];

    public Obj New(string type, int size = 32, string[]? bases = null)
    {
        var id = _types.FindIndex(t => t.Name == type);
        if (id < 0)
        {
            id = _types.Count;
            _types.Add((type, bases ?? [], []));
        }
        var o = new Obj(_objects.Count, id, size);
        _objects.Add(o);
        return o;
    }

    public Obj Array(string type, IEnumerable<Obj?> elements, int size = 32)
    {
        var a = New(type, size);
        a.Elements.AddRange(elements);
        return a;
    }

    public Obj Delegate(Obj target, string type = "System.EventHandler") => New(type, 64, DelegateBases).Set("_target", target).Set("_invocationList", null);

    public Obj Multicast(IEnumerable<Obj> delegates, string type = "System.EventHandler") =>
        New(type, 64, DelegateBases).Set("_target", null).Set("_invocationList", Array("System.Object[]", delegates));

    public Obj List(string itemType, IReadOnlyCollection<Obj> items) =>
        New($"System.Collections.Generic.List<{itemType}>", 32).Set("_items", Array(itemType + "[]", items)).Set("_size", (long)items.Count);

    public Obj Root(Obj o, KRootKind kind, string description)
    {
        RootList.Add((o, kind, description));
        return o;
    }

    public string RuntimeVersion => "10.0.0";
    public double PauseMs => 1;
    public bool ConsistentStacks => true;
    public int Unreadable => 0;

    public IReadOnlyList<HeapTypeDef> Types => _types.Select((t, id) =>
    {
        var array = t.Name.EndsWith(']');
        var first = _objects.FirstOrDefault(o => o.Type == id);
        List<HeapFieldDef> fields = array
            ? [new("[]", t.Name[..^2], KFieldKind.Reference)]
            : first?.Fields.Select(f => new HeapFieldDef(f.Name, "?", f.Value is long ? KFieldKind.Signed : KFieldKind.Reference)).ToList() ?? [];
        var flags = array ? KTypeFlags.Array : t.Name == "System.String" ? KTypeFlags.String : KTypeFlags.None;
        var module = t.Name.StartsWith("System.", StringComparison.Ordinal) ? "System.Private.CoreLib" : "App";
        return new HeapTypeDef(t.Name, module, array ? t.Name[..^2] : "", flags, fields) { Bases = t.Bases };
    }).ToList();

    public IEnumerable<HeapObject> Objects() => _objects.Select(o => new HeapObject(o.Address, o.Type, (ulong)o.Size, KGen.Gen2));

    public void References(in HeapObject obj, List<ulong> into)
    {
        var o = _objects[(int)((obj.Address - 0x10000) / 64)];
        into.AddRange(o.Fields.Select(f => f.Value).OfType<Obj>().Select(x => x.Address));
        into.AddRange(o.Elements.OfType<Obj>().Select(x => x.Address));
    }

    public bool Value(in HeapObject obj, ValueBuffer into)
    {
        var o = _objects[(int)((obj.Address - 0x10000) / 64)];
        if (o.Text is { } text)
        {
            into.Text = text;
            into.Length = (uint)text.Length;
            into.TextHash = ValueBuffer.Hash(text);
            return true;
        }
        into.Length = (uint)o.Elements.Count;
        foreach (var e in o.Elements.Take(ValueBuffer.MaxElements)) into.Slots.Add(e?.Address ?? 0);
        foreach (var (_, value) in o.Fields) into.Slots.Add(value is long n ? (ulong)n : (value as Obj)?.Address ?? 0);
        return into.Slots.Count > 0;
    }

    public IEnumerable<HeapRoot> Roots() => RootList.Select(r => new HeapRoot(r.Object.Address, r.Kind, 0, r.Description));

    public void Dispose() { }

    /// <summary>Writes a .kheap into `dir` and opens it.</summary>
    public HeapView Open(string dir, string name = "heap")
    {
        var path = Path.Combine(dir, name + ".kheap");
        SnapshotBuilder.Build(this, path, new BuildOptions(), null, CancellationToken.None);
        return new HeapView(path);
    }

    /// <summary>A static event with `n` subscribers of `subscriberType`, as in the StaticEventLeak fixture.</summary>
    public static FakeHeap StaticEvent(int n, string subscriberType = "App.Subscriber", string[]? bases = null, long? disposed = null)
    {
        var h = new FakeHeap();
        var subscribers = Enumerable.Range(0, n).Select(_ =>
        {
            var s = h.New(subscriberType, 24, bases);
            if (disposed is { } d) s.Set("_disposed", d);
            return s.Set("_payload", h.New("System.Byte[]", 280));
        }).ToList();
        var handlers = subscribers.Select(s => h.Delegate(s)).ToList();
        h.Root(n == 1 ? handlers[0] : h.Multicast(handlers), KRootKind.Static, "App.Publisher.Changed");
        return h;
    }
}

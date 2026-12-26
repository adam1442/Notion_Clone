using System.Collections.Immutable;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Diagnostics.NETCore.Client;
using Microsoft.Diagnostics.Runtime;

namespace ProfilerHost.Core.Heap;

// The only file that references ClrMD. Decision and evidence: docs/profiler/HEAP_SNAPSHOT.md.

/// <summary>Windows: PSS copy-on-write clone of the target (short pause, no dump file).</summary>
public sealed class PssHeapSource : IHeapSource
{
    public string Kind => "pss";

    public Task<IHeapCapture> CaptureAsync(int pid, string workDir, CancellationToken ct) => Task.Run<IHeapCapture>(() =>
    {
        ct.ThrowIfCancellationRequested();
        var clock = Stopwatch.StartNew();
        var target = DataTarget.CreateSnapshotAndAttach(pid, ClrMdCapture.Options());
        return ClrMdCapture.Open(target, clock.Elapsed.TotalMilliseconds, consistentStacks: false, dumpPath: null);
    }, ct);
}

/// <summary>Every OS: the runtime writes a WithHeap dump into the snapshot folder, which is read and then deleted.</summary>
public sealed class DumpHeapSource : IHeapSource
{
    public string Kind => "dump";

    public async Task<IHeapCapture> CaptureAsync(int pid, string workDir, CancellationToken ct)
    {
        var path = Path.Combine(Path.GetFullPath(workDir), "capture.dmp.tmp");
        try
        {
            var clock = Stopwatch.StartNew();
            await new DiagnosticsClient(pid).WriteDumpAsync(DumpType.WithHeap, path.Replace("%", "%%"), logDumpGeneration: false, ct).ConfigureAwait(false); // createdump expands %
            var pause = clock.Elapsed.TotalMilliseconds;
            return ClrMdCapture.Open(DataTarget.LoadDump(path, ClrMdCapture.Options()), pause, consistentStacks: true, path);
        }
        catch
        {
            ClrMdCapture.TryDelete(path); // a dump holds the whole memory of the app: never leave it behind
            throw;
        }
    }
}

internal sealed class ClrMdCapture : IHeapCapture
{
    private readonly DataTarget _target;
    private readonly ClrRuntime _runtime;
    private readonly ClrHeap _heap;
    private readonly string? _dumpPath;
    private readonly List<HeapTypeDef> _types = [];
    private readonly List<ClrType> _clrTypes = [];
    private readonly Dictionary<ulong, int> _typeIds = [];

    public string RuntimeVersion { get; }
    public double PauseMs { get; }
    public bool ConsistentStacks { get; }
    public int Unreadable { get; private set; }
    public IReadOnlyList<HeapTypeDef> Types => _types;

    public static DataTargetOptions Options() => new()
    {
        // No symbol servers: the profiler makes no network calls. The DAC comes from the local runtime.
        SymbolPaths = [],
        FileLocator = new NoDownloads(),
        CacheOptions = new CacheOptions { MaxDumpCacheSize = 128L * 1024 * 1024, CacheMethods = false },
    };

    /// <summary>Same answer as ClrMD's default with no symbol servers, without its cache folder and sign-in libraries.</summary>
    private sealed class NoDownloads : IFileLocator
    {
        public string? FindPEImage(string fileName, int buildTimeStamp, int imageSize, bool checkProperties) => null;

        public string? FindPEImage(string fileName, SymbolProperties archivedUnder, ImmutableArray<byte> buildIdOrUUID, OSPlatform originalPlatform, bool checkProperties) => null;
    }

    public static void TryDelete(string path)
    {
        try { File.Delete(path); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* removed with the folder */ }
    }

    public static ClrMdCapture Open(DataTarget target, double pauseMs, bool consistentStacks, string? dumpPath)
    {
        try { return new ClrMdCapture(target, pauseMs, consistentStacks, dumpPath); }
        catch
        {
            target.Dispose();
            throw;
        }
    }

    private ClrMdCapture(DataTarget target, double pauseMs, bool consistentStacks, string? dumpPath)
    {
        _target = target;
        _dumpPath = dumpPath;
        PauseMs = pauseMs;
        ConsistentStacks = consistentStacks;
        var info = target.ClrVersions.FirstOrDefault() ?? throw new InvalidOperationException("No .NET runtime was found in the process.");
        RuntimeVersion = info.Version.ToString();
        _runtime = CreateRuntime(info);
        _heap = _runtime.Heap;
        if (!_heap.CanWalkHeap) throw new InvalidOperationException("The heap cannot be walked right now (a garbage collection was running). Try again.");
    }

    /// <summary>
    /// With symbol servers off, ClrMD does not resolve a bare DAC name by itself: use the one that ships next to the
    /// target's runtime (on Windows its signature is still verified).
    /// </summary>
    private static ClrRuntime CreateRuntime(ClrInfo info)
    {
        var name = OperatingSystem.IsWindows() ? "mscordaccore.dll" : OperatingSystem.IsMacOS() ? "libmscordaccore.dylib" : "libmscordaccore.so";
        var folder = Path.GetDirectoryName(info.ModuleInfo.FileName);
        if (folder is { Length: > 0 } && Path.IsPathFullyQualified(folder) && File.Exists(Path.Combine(folder, name)))
            return info.CreateRuntime(Path.Combine(folder, name), ignoreMismatch: !OperatingSystem.IsWindows());
        return info.CreateRuntime();
    }

    public IEnumerable<HeapObject> Objects()
    {
        foreach (var segment in _heap.Segments.OrderBy(s => s.ObjectRange.Start))
        {
            using var objects = segment.EnumerateObjects().GetEnumerator();
            while (true)
            {
                HeapObject item;
                try
                {
                    if (!objects.MoveNext()) break;
                    var o = objects.Current;
                    if (!o.IsValid || o.Type is null)
                    {
                        Unreadable++;
                        continue;
                    }
                    if (o.Type.IsFree) continue;
                    item = new HeapObject(o.Address, TypeId(o.Type), o.Size, Generation(segment, o.Address));
                }
                catch (Exception e) when (e is not OutOfMemoryException)
                {
                    Unreadable++; // the rest of this segment is lost, the other segments are not
                    break;
                }
                yield return item;
            }
        }
    }

    private static byte Generation(ClrSegment segment, ulong address) => segment.Kind switch
    {
        GCSegmentKind.Generation0 => KGen.Gen0,
        GCSegmentKind.Generation1 => KGen.Gen1,
        GCSegmentKind.Generation2 => KGen.Gen2,
        GCSegmentKind.Large => KGen.Loh,
        GCSegmentKind.Pinned => KGen.Poh,
        GCSegmentKind.Frozen => KGen.Frozen,
        GCSegmentKind.Ephemeral => (int)segment.GetGeneration(address) switch { 0 => KGen.Gen0, 1 => KGen.Gen1, 2 => KGen.Gen2, _ => KGen.Unknown },
        _ => KGen.Unknown,
    };

    private int TypeId(ClrType type)
    {
        // Some types share a method table of 0; those are kept apart by name.
        var key = type.MethodTable != 0 ? type.MethodTable : (ulong)(type.Name ?? "?").GetHashCode();
        if (_typeIds.TryGetValue(key, out var id)) return id;
        var flags = KTypeFlags.None;
        if (type.ElementType == ClrElementType.Struct) flags |= KTypeFlags.ValueType; // boxed struct
        if (type.IsArray) flags |= KTypeFlags.Array;
        if (type.IsString) flags |= KTypeFlags.String;
        if (type.IsFinalizable) flags |= KTypeFlags.Finalizable;
        var fields = new List<HeapFieldDef>();
        if (type.IsArray)
        {
            var element = type.ComponentType;
            var kind = element is null ? KFieldKind.Other : Kind(element.ElementType);
            fields.Add(new HeapFieldDef("[]", element?.Name ?? "?", kind));
        }
        else if (!type.IsString)
        {
            foreach (var f in type.Fields.Take(ValueBuffer.MaxFields))
                fields.Add(new HeapFieldDef(f.Name ?? "?", f.Type?.Name ?? f.ElementType.ToString(), Kind(f.ElementType)));
        }
        id = _types.Count;
        _types.Add(new HeapTypeDef(type.Name ?? "<unknown type>", Path.GetFileNameWithoutExtension(type.Module?.Name ?? ""),
            type.IsArray ? type.ComponentType?.Name ?? "" : "", flags, fields) { Bases = BaseNames(type) });
        _clrTypes.Add(type);
        _typeIds[key] = id;
        return id;
    }

    private static KFieldKind Kind(ClrElementType type) => type switch
    {
        ClrElementType.Boolean => KFieldKind.Boolean,
        ClrElementType.Char => KFieldKind.Char,
        ClrElementType.Int8 or ClrElementType.Int16 or ClrElementType.Int32 or ClrElementType.Int64 or ClrElementType.NativeInt => KFieldKind.Signed,
        ClrElementType.UInt8 or ClrElementType.UInt16 or ClrElementType.UInt32 or ClrElementType.UInt64 or ClrElementType.NativeUInt => KFieldKind.Unsigned,
        ClrElementType.Float => KFieldKind.Single,
        ClrElementType.Double => KFieldKind.Double,
        ClrElementType.String or ClrElementType.Class or ClrElementType.Object or ClrElementType.Array or ClrElementType.SZArray => KFieldKind.Reference,
        _ => KFieldKind.Other,
    };

    private static List<string> BaseNames(ClrType type)
    {
        var names = new List<string>();
        for (var b = type.BaseType; b is not null && names.Count < 16 && b.Name is not (null or "System.Object"); b = b.BaseType)
            names.Add(b.Name);
        return names;
    }

    public void References(in HeapObject obj, List<ulong> into)
    {
        try
        {
            var type = _clrTypes[obj.TypeId];
            if (!type.ContainsPointers && !type.IsCollectible) return;
            foreach (var address in _heap.GetObject(obj.Address, type).EnumerateReferenceAddresses())
                if (address != 0) into.Add(address);
        }
        catch (Exception e) when (e is not OutOfMemoryException) { Unreadable++; }
    }

    public bool Value(in HeapObject obj, ValueBuffer into)
    {
        try
        {
            var type = _clrTypes[obj.TypeId];
            var o = _heap.GetObject(obj.Address, type);
            var pointer = _target.DataReader.PointerSize;
            if (type.IsString)
            {
                var text = o.AsString(1 << 16) ?? "";
                var overhead = (ulong)(pointer * 2 + 6); // object header, method table, length, terminator
                into.Length = (uint)((Math.Max(obj.Size, overhead) - overhead) / 2);
                into.Text = text;
                into.TextHash = ValueBuffer.Hash(text);
                return true;
            }
            if (type.IsArray)
            {
                var array = o.AsArray();
                into.Length = (uint)array.Length;
                var kind = _types[obj.TypeId].Fields[0].Kind;
                var take = Math.Min(array.Length, ValueBuffer.MaxElements);
                var size = type.ComponentSize;
                if (array.Rank != 1 || kind == KFieldKind.Other || take == 0 || size is < 1 or > 8) return true;
                Span<byte> raw = stackalloc byte[ValueBuffer.MaxElements * 8];
                var bytes = take * size;
                // Elements of a one-dimensional array start after the method table and the pointer-aligned length.
                if (_target.DataReader.Read(obj.Address + (ulong)(pointer * 2), raw[..bytes]) != bytes) return true;
                for (var i = 0; i < take; i++) into.Slots.Add(Bits(raw.Slice(i * size, size), kind));
                return true;
            }
            var fields = _types[obj.TypeId].Fields;
            if (fields.Count == 0) return false;
            var index = 0;
            Span<byte> buffer = stackalloc byte[8];
            foreach (var f in type.Fields.Take(ValueBuffer.MaxFields))
            {
                var kind = fields[index++].Kind;
                ulong bits = 0;
                if (kind == KFieldKind.Reference) bits = f.ReadObject(obj.Address, interior: false).Address;
                else if (kind != KFieldKind.Other)
                {
                    var size = Math.Clamp(f.Size, 1, 8);
                    if (_target.DataReader.Read(f.GetAddress(obj.Address), buffer[..size]) == size) bits = Bits(buffer[..size], kind);
                }
                into.Slots.Add(bits);
            }
            return true;
        }
        catch (Exception e) when (e is not OutOfMemoryException)
        {
            into.Clear();
            return false;
        }
    }

    /// <summary>Widens a little-endian primitive to 64 bits (sign-extended for signed types).</summary>
    private static ulong Bits(ReadOnlySpan<byte> raw, KFieldKind kind)
    {
        ulong v = 0;
        for (var i = raw.Length - 1; i >= 0; i--) v = (v << 8) | raw[i];
        if (kind == KFieldKind.Signed && raw.Length < 8)
        {
            var shift = 64 - raw.Length * 8;
            v = (ulong)((long)(v << shift) >> shift);
        }
        return v;
    }

    public IEnumerable<HeapRoot> Roots()
    {
        foreach (var root in StaticRoots()) yield return root;
        foreach (var root in Guard(_heap.EnumerateRoots()))
        {
            if (root.RootKind == ClrRootKind.Stack) continue; // listed per thread below, with the thread id
            var (kind, text) = root switch
            {
                ClrHandle h when root.RootKind is ClrRootKind.PinnedHandle or ClrRootKind.AsyncPinnedHandle => (KRootKind.PinnedHandle, h.HandleKind + " handle"),
                ClrHandle h => (KRootKind.StrongHandle, h.HandleKind + " handle"),
                _ when root.RootKind == ClrRootKind.FinalizerQueue => (KRootKind.Finalizer, "waiting for its finalizer"),
                _ when root.RootKind == ClrRootKind.StaticVar => (KRootKind.Static, "static storage"),
                _ when root.RootKind == ClrRootKind.ThreadStaticVar => (KRootKind.ThreadStatic, "thread-static storage"),
                _ => (KRootKind.Other, root.RootKind.ToString()),
            };
            yield return new HeapRoot(root.Object.Address, kind, 0, text);
        }
        foreach (var thread in _runtime.Threads.Where(t => t.IsAlive))
        {
            foreach (var root in Guard(thread.EnumerateStackRoots()))
            {
                var method = root.StackFrame?.Method;
                var where = method is null ? "local variable" : $"local in {method.Type?.Name}.{method.Name}";
                yield return new HeapRoot(root.Object.Address, KRootKind.Stack, thread.ManagedThreadId, where);
            }
        }
    }

    /// <summary>
    /// Names the static fields ("Namespace.Type.field"). The runtime keeps statics alive through shared object[]
    /// buckets, which are also roots; these entries add the direct, readable root.
    /// </summary>
    private IEnumerable<HeapRoot> StaticRoots()
    {
        var types = new Dictionary<ulong, ClrType>();
        foreach (var type in _clrTypes) types[type.MethodTable] = type; // includes constructed generics seen on the heap
        foreach (var module in Guard(_runtime.EnumerateModules()))
            foreach (var (methodTable, _) in Guard(module.EnumerateTypeDefToMethodTableMap()))
                if (methodTable != 0 && !types.ContainsKey(methodTable) && _runtime.GetTypeByMethodTable(methodTable) is { } type)
                    types[methodTable] = type;

        var domains = _runtime.AppDomains;
        foreach (var type in types.Values)
        {
            var found = new List<HeapRoot>();
            try
            {
                foreach (var field in type.StaticFields)
                {
                    if (!field.IsObjectReference) continue;
                    foreach (var domain in domains)
                    {
                        var value = field.ReadObject(domain);
                        if (value.Address != 0 && value.IsValid)
                            found.Add(new HeapRoot(value.Address, KRootKind.Static, 0, $"{type.Name}.{field.Name}"));
                    }
                }
            }
            catch (Exception e) when (e is not OutOfMemoryException) { /* statics of this type stay unnamed */ }
            try
            {
                // Not optional: on .NET 10 EnumerateRoots does not report every [ThreadStatic] value (measured).
                foreach (var field in type.ThreadStaticFields)
                {
                    if (!field.IsObjectReference) continue;
                    foreach (var thread in _runtime.Threads.Where(t => t.IsAlive))
                    {
                        var value = field.ReadObject(thread);
                        if (value.Address != 0 && value.IsValid)
                            found.Add(new HeapRoot(value.Address, KRootKind.ThreadStatic, thread.ManagedThreadId, $"{type.Name}.{field.Name}"));
                    }
                }
            }
            catch (Exception e) when (e is not OutOfMemoryException) { /* this type's thread statics stay unnamed */ }
            foreach (var root in found) yield return root;
        }
    }

    private IEnumerable<T> Guard<T>(IEnumerable<T> source)
    {
        using var items = source.GetEnumerator();
        while (true)
        {
            T item;
            try
            {
                if (!items.MoveNext()) yield break;
                item = items.Current;
            }
            catch (Exception e) when (e is not OutOfMemoryException)
            {
                Unreadable++;
                yield break;
            }
            yield return item;
        }
    }

    public void Dispose()
    {
        _runtime.Dispose();
        _target.Dispose();
        if (_dumpPath is not null) TryDelete(_dumpPath);
    }
}

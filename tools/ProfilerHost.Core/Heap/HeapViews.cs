using System.Globalization;
using ProfilerHost.Core.Protocol;

namespace ProfilerHost.Core.Heap;

/// <summary>Read-only queries over one loaded `.kheap`. Every answer is a page or a Top-N.</summary>
public sealed partial class HeapView : IDisposable
{
    private const int MaxRows = 500;
    private const int MaxPreview = 200;

    private readonly KHeapReader _reader;
    private readonly KType[] _types;
    private readonly KField[] _fields;
    private readonly uint[] _typeIds, _sizes;
    private readonly byte[] _flags, _generations;
    private ulong[]? _addresses;
    private uint[]? _valueOffsets, _firstEdge;
    private KRoot[]? _roots;

    public HeapView(string path)
    {
        _path = path;
        _reader = KHeapReader.Open(path);
        try
        {
            _types = _reader.Column<KType>(KSection.Types);
            _fields = _reader.Column<KField>(KSection.Fields);
            _typeIds = _reader.Column<uint>(KSection.TypeId);
            _sizes = _reader.Column<uint>(KSection.Size);
            _flags = _reader.Column<byte>(KSection.Flags);
            _generations = _reader.Column<byte>(KSection.Generation);
            _ = _reader.Strings;
        }
        catch
        {
            _reader.Dispose();
            throw;
        }
    }

    public bool Partial => (_reader.Flags & KFileFlags.Partial) != 0;

    private ulong[] Addresses => _addresses ??= _reader.Column<ulong>(KSection.Address);
    private uint[] ValueOffsets => _valueOffsets ??= _reader.Column<uint>(KSection.ValueOffset);
    private KRoot[] Roots => _roots ??= _reader.Column<KRoot>(KSection.Roots);
    private string S(uint id) => _reader.Strings[id];
    private string TypeName(int type) => S(_types[type].NameId);
    private bool Is(int type, KTypeFlags flag) => ((KTypeFlags)_types[type].Flags & flag) != 0;
    private bool IsGarbage(int i) => (_flags[i] & (byte)KObjectFlags.Garbage) != 0;
    private static string Hex(ulong a) => "0x" + a.ToString("x", CultureInfo.InvariantCulture);
    private static int Page(int limit) => limit <= 0 ? 50 : Math.Min(limit, MaxRows);

    /// <summary>With the solution's assembly names: exact. Without: "not a framework assembly" (a guess).</summary>
    public static bool IsUser(string module, string[]? userModules) => userModules is { Length: > 0 }
        ? userModules.Contains(module, StringComparer.OrdinalIgnoreCase)
        : !(module.Length == 0 || module is "mscorlib" or "netstandard" or "WindowsBase" or "System"
            || module.StartsWith("System.", StringComparison.Ordinal) || module.StartsWith("Microsoft.", StringComparison.Ordinal)
            || module.StartsWith("Presentation", StringComparison.Ordinal));

    private (long[] Count, long[] Bytes, long[][] Generations) Count(bool includeGarbage)
    {
        var count = new long[_types.Length];
        var bytes = new long[_types.Length];
        var generations = new long[_types.Length][];
        for (var t = 0; t < _types.Length; t++) generations[t] = new long[KGen.Count];
        for (var i = 0; i < _typeIds.Length; i++)
        {
            if (!includeGarbage && IsGarbage(i)) continue;
            var t = (int)_typeIds[i];
            count[t]++;
            bytes[t] += _sizes[i];
            generations[t][_generations[i]]++;
        }
        return (count, bytes, generations);
    }

    private List<HeapTypeRow> Rows(HeapParams p, out long totalCount, out long totalBytes)
    {
        var (count, bytes, generations) = Count(p.IncludeGarbage);
        totalCount = count.Sum();
        var total = totalBytes = bytes.Sum();
        var rows = new List<HeapTypeRow>();
        for (var t = 0; t < _types.Length; t++)
        {
            if (count[t] == 0 || count[t] < p.MinCount) continue;
            var name = TypeName(t);
            var module = S(_types[t].ModuleId);
            var user = IsUser(module, p.UserModules);
            if (p.MyCodeOnly && !user) continue;
            if (!string.IsNullOrEmpty(p.NamespacePrefix) && !name.StartsWith(p.NamespacePrefix, StringComparison.Ordinal)) continue;
            if (!string.IsNullOrEmpty(p.Filter) && !name.Contains(p.Filter, StringComparison.OrdinalIgnoreCase)) continue;
            rows.Add(new HeapTypeRow(t, name, module, count[t], bytes[t], total == 0 ? 0 : Math.Round(100.0 * bytes[t] / total, 2), generations[t],
                Is(t, KTypeFlags.Array), Is(t, KTypeFlags.ValueType), user));
        }
        rows.Sort((a, b) =>
        {
            var by = p.Sort switch
            {
                "name" => 0,
                "count" => b.Count.CompareTo(a.Count),
                _ => b.Bytes.CompareTo(a.Bytes),
            };
            return by != 0 ? by : string.CompareOrdinal(a.Type, b.Type);
        });
        return rows;
    }

    public HeapTypesResult Types(HeapParams p)
    {
        var rows = Rows(p, out var count, out var bytes);
        return new(rows.Count, rows.Skip(Math.Max(0, p.Offset)).Take(Page(p.Limit)).ToList(), count, bytes, Partial);
    }

    public HeapSummaryResult Summary(SnapshotInfo info, HeapParams p)
    {
        var count = new long[KGen.Count];
        var bytes = new long[KGen.Count];
        long strings = 0, stringBytes = 0;
        var offsets = ValueOffsets;
        // hash + length → (copies, bytes of one copy, first object)
        var copies = new Dictionary<(ulong, uint), (long Count, uint Size, int First)>();
        for (var i = 0; i < _typeIds.Length; i++)
        {
            if (!p.IncludeGarbage && IsGarbage(i)) continue;
            count[_generations[i]]++;
            bytes[_generations[i]] += _sizes[i];
            if (!Is((int)_typeIds[i], KTypeFlags.String)) continue;
            strings++;
            stringBytes += _sizes[i];
            if (offsets.Length == 0 || _reader.Value(offsets[i]) is not { } v) continue;
            var key = (v.Hash, v.Length);
            copies[key] = copies.TryGetValue(key, out var c) ? (c.Count + 1, c.Size, c.First) : (1, _sizes[i], i);
        }
        var duplicates = copies.Where(c => c.Value.Count > 1)
            .OrderByDescending(c => (c.Value.Count - 1) * c.Value.Size).ThenBy(c => c.Value.First).Take(20)
            .Select(c => new DuplicateStringRow(_reader.Value(offsets[c.Value.First])!.Text, c.Key.Item2, c.Value.Count, (c.Value.Count - 1) * c.Value.Size))
            .ToList();
        var roots = Roots.GroupBy(r => (KRootKind)r.Kind).OrderBy(g => g.Key).Select(g => new RootCountRow(Camel(g.Key), g.Count())).ToList();
        var generations = Enumerable.Range(0, KGen.Count).Where(g => count[g] > 0).Select(g => new GenerationRow(g, count[g], bytes[g])).ToList();
        var truncated = (_reader.Flags & (KFileFlags.ValuesTruncated | KFileFlags.TypesOnly)) != 0;
        return new(info, generations, roots, new StringStats(strings, stringBytes, truncated, duplicates), Rows(p, out _, out _).Take(10).ToList());
    }

    private static string Camel(KRootKind kind) => char.ToLowerInvariant(kind.ToString()[0]) + kind.ToString()[1..];

    public HeapInstancesResult Instances(HeapParams p)
    {
        if (p.TypeId is not { } type || type < 0 || type >= _types.Length) throw new ProtocolException("E_BAD_REQUEST", "Unknown `typeId`.");
        var rows = new List<HeapInstanceRow>();
        var total = 0;
        var skip = Math.Max(0, p.Offset);
        var limit = Page(p.Limit);
        for (var i = 0; i < _typeIds.Length; i++)
        {
            if (_typeIds[i] != type || (!p.IncludeGarbage && IsGarbage(i))) continue;
            if (total++ < skip || rows.Count >= limit) continue;
            rows.Add(new HeapInstanceRow(Hex(Addresses[i]), _sizes[i], _generations[i], IsGarbage(i), Preview(i)));
        }
        return new(total, rows);
    }

    private ValueRecord? Record(int i) => ValueOffsets.Length == 0 ? null : _reader.Value(ValueOffsets[i]);

    private string? Preview(int i)
    {
        if (Record(i) is not { } v) return null;
        var type = (int)_typeIds[i];
        if (Is(type, KTypeFlags.String)) return Quote(v);
        var parts = new List<string>();
        for (var s = 0; s < v.SlotCount && parts.Count < 4; s++)
        {
            var field = Field(type, Is(type, KTypeFlags.Array) ? 0 : s);
            if (field is not { } f || (KFieldKind)f.Kind is KFieldKind.Reference or KFieldKind.Other) continue;
            var text = Primitive((KFieldKind)f.Kind, v.Slot(s));
            parts.Add(Is(type, KTypeFlags.Array) ? text : $"{S(f.NameId)}={text}");
        }
        var preview = string.Join(", ", parts);
        if (Is(type, KTypeFlags.Array)) preview = parts.Count == 0 ? $"length {v.Length}" : $"length {v.Length}: {preview}";
        return preview.Length == 0 ? null : preview.Length > MaxPreview ? preview[..MaxPreview] : preview;
    }

    private static string Quote(ValueRecord v) => "\"" + v.Text + (v.Length > v.Text.Length ? "…\"" : "\"");

    private static string Primitive(KFieldKind kind, ulong bits) => kind switch
    {
        KFieldKind.Boolean => bits != 0 ? "true" : "false",
        KFieldKind.Char => "'" + (char)bits + "'",
        KFieldKind.Signed => ((long)bits).ToString(CultureInfo.InvariantCulture),
        KFieldKind.Unsigned => bits.ToString(CultureInfo.InvariantCulture),
        KFieldKind.Single => BitConverter.Int32BitsToSingle((int)bits).ToString(CultureInfo.InvariantCulture),
        KFieldKind.Double => BitConverter.UInt64BitsToDouble(bits).ToString(CultureInfo.InvariantCulture),
        _ => "{struct}",
    };

    private KField? Field(int type, int index) =>
        index >= 0 && index < _types[type].FieldCount ? _fields[_types[type].FirstField + index] : null;

    public HeapObjectResult Object(HeapParams p)
    {
        var text = p.Address ?? "";
        if (!ulong.TryParse(text.StartsWith("0x", StringComparison.OrdinalIgnoreCase) ? text[2..] : text, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var address))
            throw new ProtocolException("E_BAD_REQUEST", "`address` must be a hexadecimal number.");
        var i = Array.BinarySearch(Addresses, address);
        if (i < 0) throw new ProtocolException("E_BAD_REQUEST", "There is no object at this address in the snapshot.");
        var type = (int)_typeIds[i];
        var record = Record(i);
        var fields = new List<HeapFieldRow>();
        var isArray = Is(type, KTypeFlags.Array);
        var isString = Is(type, KTypeFlags.String);
        var truncated = false;
        if (record is not null && !isString)
        {
            var declared = isArray ? (long)record.Length : _types[type].FieldCount;
            var shown = Math.Min(record.SlotCount, 200);
            truncated = declared > shown && (!isArray || record.SlotCount > 0);
            for (var s = 0; s < shown; s++)
            {
                if (Field(type, isArray ? 0 : s) is not { } f) break;
                var kind = (KFieldKind)f.Kind;
                var bits = record.Slot(s);
                string value;
                string? target = null;
                if (kind != KFieldKind.Reference) value = kind == KFieldKind.Other ? "{struct}" : Primitive(kind, bits);
                else if (bits == ulong.MaxValue) value = "null";
                else if (bits >= KHeapFormat.NullIndex || bits >= (ulong)_typeIds.Length) value = "(not in the snapshot)";
                else
                {
                    var j = (int)bits;
                    target = Hex(Addresses[j]);
                    value = Is((int)_typeIds[j], KTypeFlags.String) && Record(j) is { } str ? Quote(str) : TypeName((int)_typeIds[j]);
                }
                fields.Add(new HeapFieldRow(isArray ? $"[{s}]" : S(f.NameId), S(f.TypeNameId), value, target));
            }
        }
        _firstEdge ??= _reader.Column<uint>(KSection.FirstEdge);
        var references = _firstEdge.Length == 0 ? 0 : (int)(_firstEdge[i + 1] - _firstEdge[i]);
        var roots = Roots.Where(r => r.Object == i).Take(20)
            .Select(r => new HeapRootRow(Camel((KRootKind)r.Kind), S(r.DescriptionId), (int)r.ThreadId)).ToList();
        return new(Hex(address), type, TypeName(type), _sizes[i], _generations[i], IsGarbage(i), (_flags[i] & (byte)KObjectFlags.Finalizable) != 0,
            isArray || isString ? record?.Length : null, isString && record is not null ? record.Text : null, fields, truncated, references, roots);
    }

    /// <summary>Per type (name + assembly). Object identity is not compared: the GC moves objects.</summary>
    private Dictionary<(string Type, string Module), (long Count, long Bytes)> ByName(bool includeGarbage)
    {
        var (count, bytes, _) = Count(includeGarbage);
        var result = new Dictionary<(string, string), (long, long)>();
        for (var t = 0; t < _types.Length; t++)
        {
            if (count[t] == 0) continue;
            var key = (TypeName(t), S(_types[t].ModuleId));
            var old = result.GetValueOrDefault(key);
            result[key] = (old.Item1 + count[t], old.Item2 + bytes[t]);
        }
        return result;
    }

    private static bool Matches(HeapParams p, string type, string module) =>
        (!p.MyCodeOnly || IsUser(module, p.UserModules))
        && (string.IsNullOrEmpty(p.NamespacePrefix) || type.StartsWith(p.NamespacePrefix, StringComparison.Ordinal))
        && (string.IsNullOrEmpty(p.Filter) || type.Contains(p.Filter, StringComparison.OrdinalIgnoreCase));

    public static HeapDiffResult Diff(HeapView a, HeapView b, HeapParams p)
    {
        var left = a.ByName(p.IncludeGarbage);
        var right = b.ByName(p.IncludeGarbage);
        var rows = new List<HeapDiffRow>();
        foreach (var key in left.Keys.Union(right.Keys))
        {
            var x = left.GetValueOrDefault(key);
            var y = right.GetValueOrDefault(key);
            if ((x.Count == y.Count && x.Bytes == y.Bytes) || !Matches(p, key.Type, key.Module)) continue;
            rows.Add(new HeapDiffRow(key.Type, key.Module, x.Count, y.Count, y.Count - x.Count, x.Bytes, y.Bytes, y.Bytes - x.Bytes,
                IsUser(key.Module, p.UserModules)));
        }
        rows.Sort((m, n) =>
        {
            var by = p.Sort switch
            {
                "name" => 0,
                "deltaCount" => n.DeltaCount.CompareTo(m.DeltaCount),
                _ => n.DeltaBytes.CompareTo(m.DeltaBytes),
            };
            return by != 0 ? by : string.CompareOrdinal(m.Type, n.Type);
        });
        return new(rows.Count, rows.Skip(Math.Max(0, p.Offset)).Take(Page(p.Limit)).ToList(),
            left.Values.Sum(v => v.Count), right.Values.Sum(v => v.Count), left.Values.Sum(v => v.Bytes), right.Values.Sum(v => v.Bytes),
            a.Partial || b.Partial);
    }

    /// <summary>Types whose count grows strictly from each snapshot to the next (oldest first).</summary>
    public static HeapTrendResult Trend(IReadOnlyList<Dictionary<(string Type, string Module), (long Count, long Bytes)>> series, bool partial, HeapParams p)
    {
        var rows = new List<HeapTrendRow>();
        foreach (var key in series[^1].Keys)
        {
            var counts = series.Select(s => s.GetValueOrDefault(key).Count).ToArray();
            if (!counts.Zip(counts.Skip(1)).All(pair => pair.Second > pair.First) || !Matches(p, key.Type, key.Module)) continue;
            rows.Add(new HeapTrendRow(key.Type, key.Module, counts, series.Select(s => s.GetValueOrDefault(key).Bytes).ToArray(), IsUser(key.Module, p.UserModules)));
        }
        rows.Sort((m, n) =>
        {
            var by = (n.Bytes[^1] - n.Bytes[0]).CompareTo(m.Bytes[^1] - m.Bytes[0]);
            return by != 0 ? by : string.CompareOrdinal(m.Type, n.Type);
        });
        return new(rows.Count, rows.Skip(Math.Max(0, p.Offset)).Take(Page(p.Limit)).ToList(), partial);
    }

    public Dictionary<(string Type, string Module), (long Count, long Bytes)> TypeTotals(bool includeGarbage) => ByName(includeGarbage);

    public void Dispose() => _reader.Dispose();
}

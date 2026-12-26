# Heap snapshots (Agent 05)

Code: `tools/ProfilerHost.Core/Heap/`. Only `ClrMdSource.cs` references ClrMD; everything else works on the
`IHeapSource` / `IHeapCapture` interfaces and compiles and tests without a real process.

## 1. How a heap is read — decision and evidence

| Option | Verdict | Evidence |
|---|---|---|
| (a) `DataTarget.CreateSnapshotAndAttach` | **Windows default** (`pss`) | ClrMD 4 `DataTarget.cs`: on Windows it is a `WindowsProcessDataReader` in `Snapshot` mode (`PssCaptureSnapshot` with `PSS_CAPTURE_VA_CLONE`): copy-on-write, no file. |
| (a) on Linux/macOS | rejected | Same method, but `LinuxSnapshotTarget` calls `WriteDump(DumpType.Full)` into a temp file: not a snapshot, only a bigger dump than (c). |
| (b) `AttachToProcess(suspend: true)` | rejected | The app stays stopped for the whole walk; on Linux it needs ptrace rights. |
| (c) `DiagnosticsClient.WriteDump(WithHeap)` + `LoadDump` | **Linux default and Windows fallback** (`dump`) | Works on Linux CI; the walk happens after the app resumed. Costs disk; the dump is deleted at once. |
| (d) EventPipe `GCHeapDump` (dotnet-gcdump) | rejected as the source | Type-level graph without field values or usable object identity, forces a gen2 GC, events can be lost. Its trigger (`GCHeapCollect` keyword) *is* used for "collect garbage first". |

**Thread stacks under PSS are not reliable.** ClrMD issue #1535: registers come from the *live* thread while memory
comes from the clone. So `stackRootsReliable = false` for `pss`, and when the app was collected first the host does not
call anything garbage (a missed stack root would mislabel a live object). With `dump`, both come from the same moment.

**Collect garbage first** (`collectFirst`, default true): an EventPipe session with `Microsoft-Windows-DotNETRuntime`,
keywords `GC | GCHeapCollect (0x800000)` forces one blocking gen2 collection; the host waits for its `GCStop`
(`collected`, `collectMs`). It pauses the app; the UI must say so. No finalizers are awaited.

**`pauseMs`** is the measured duration of the snapshot call (`CreateSnapshotAndAttach` or `WriteDump`): an upper bound
of the freeze, not including `collectMs`.

### Things ClrMD does that we had to handle (found by tests)
* It defaults to Microsoft's symbol server. We set `SymbolPaths = []` and a `FileLocator` that returns nothing, so
  **no network calls** and no symbol cache folder.
* With that, it does not find the DAC by bare name: we use the one next to the target's runtime (signature verified on
  Windows). ⏭ Consequence, unverified: **single-file** self-contained apps have no DAC beside them → `E_SNAPSHOT_FAILED`.
* On .NET 10, `EnumerateRoots` did **not** report a `[ThreadStatic]` value (on .NET 8 it did); it was flagged garbage.
  We read `ThreadStaticFields` ourselves (test: `ThreadHeld`).
* `Azure.Core` must ship (the JIT resolves it in `DataTarget.FileLocator`); `Azure.Identity` and MSAL are removed
  from the host output.
* Pinned to **4.2.751201**: 4.0 has no `StaticVar` / `ThreadStaticVar` root kinds.

## 2. What is in the numbers
* All non-free objects in every GC segment, including **frozen** (non-GC heap: string literals …). Frozen objects are
  never collected, so they are never garbage and seed the reachability walk.
* **Garbage** = not reachable from any root (BFS). Excluded from statistics unless `includeGarbage`. `garbageObjects`
  is null when it was not computed (types-only, partial, or PSS after collecting).
* References include dependent handles (`ConditionalWeakTable`). Weak handles are not roots.
* Sizes are shallow, as the runtime reports them, without alignment padding (a 100-char string is 222 bytes).
* **Objects cannot be matched across snapshots** (the GC moves them; addresses are reused). Diffs and trends are by
  type name + assembly. There is deliberately no "new since A" list of objects.
* "Your code" = `userModules` if given, otherwise "not a framework assembly" (a heuristic).
* Duplicate strings are grouped by (length, 64-bit FNV-1a of the first 65 536 chars).

## 3. Limits, pre-flight, partial results
| Limit | Default | Result when hit |
|---|---|---|
| objects | 5 000 000 (and ≤ `maxFileMB` / 40) | `partial`, reason |
| file size | 600 MB | references stop, `partial`, reason |
| edges | 60 000 000 | same |
| value previews | 128 MB | `valuesTruncated` (statistics stay complete, not partial) |
| roots | 1 000 000 | `partial` |

A partial snapshot has no garbage claims. `mode: "types"` keeps counts, sizes and generations only.

Pre-flight (from the target's working set, an **estimate**): `snapshot.take` answers `E_LOW_MEMORY` / `E_LOW_DISK`
unless `force: true`; `env.check { pid }` returns the same as warnings. Snapshot, recording and analysis share one
heavy-work gate, so a snapshot *during* a recording answers `E_BUSY`.

## 4. Files
```
<data>/profiler/<workspaceKey>/snapshots/<id>/             quick snapshot
<data>/profiler/<workspaceKey>/<sessionId>/snapshots/<id>/ snapshot of a session (+ markers.json, session.snapshotIds)
    snapshot.json   SnapshotInfo (HeapMessages.cs)
    heap.kheap
```
The quota (default 2 GB) covers both; oldest first. A dump exists only as `capture.dmp.tmp` while reading (it holds the
whole memory of the app) and is deleted on success, failure and cancel. A killed host can leave it behind: the next
`snapshot.take` in the workspace removes folders without `snapshot.json` that are older than 15 minutes (not earlier,
so it can stay on disk until then). `.kheap` holds string previews (≤ 200 chars) and
primitive field values: it is user data and never leaves the PC.

## 5. `.kheap` format, version 1
Little-endian. Offsets are from the start of the file. Sections start on 8-byte boundaries and can be memory-mapped as
plain arrays. No compression (the directory `flags` field is reserved for it).

**Header (64 bytes)**

| Offset | Type | Field |
|---|---|---|
| 0 | 8 bytes | magic `KHEAP\0\0\0` |
| 8 | u32 | version = 1 (anything else is refused with a message) |
| 12 | u32 | header size = 64 |
| 16 | u32 | section count (≤ 16) |
| 20 | u32 | flags: 1 partial, 2 types-only, 4 values truncated, 8 garbage computed |
| 24 | i64 | N = objects |
| 32 | i64 | E = edges |
| 40 | i32 | T = types |
| 44 | i32 | R = roots |
| 48 | 8 bytes | zero |
| 56 | u32 | CRC-32 of the section directory |
| 60 | u32 | CRC-32 of bytes 0–59 |

**Section directory** at offset 64: 16 entries of 32 bytes `{u32 id, u32 flags=0, i64 offset, i64 length, u32 crc32, u32 0}`
(unused entries are zero). Data starts at 576. CRC-32 is the IEEE one (zlib).

| Id | Section | Element (count) |
|---|---|---|
| 1 | Strings | `u32 count; u32 offset[count+1]; UTF-8 bytes` (offsets relative to the bytes). Id 0 = "" |
| 2 | Types | 24 B × T: `u32 nameId, moduleId, elementNameId, flags(1 value type, 2 array, 4 string, 8 finalizable), firstField, fieldCount` |
| 3 | Fields | 12 B: `u32 nameId, typeNameId, kind` (0 ref, 1 bool, 2 char, 3 int, 4 uint, 5 float, 6 double, 7 other). An array type has one field `[]` = its element |
| 4 | Address | u64 × N, strictly ascending |
| 5 | TypeId | u32 × N |
| 6 | Size | u32 × N (bit 4 of Flags: clamped) |
| 7 | FirstEdge | u32 × (N+1); absent in types-only |
| 8 | Edges | u32 × E: **target object index**; absent in types-only |
| 9 | Generation | u8 × N: 0, 1, 2, 3 LOH, 4 POH, 5 frozen, 6 unknown |
| 10 | Flags | u8 × N: 1 garbage, 2 finalizable, 4 size clamped |
| 11 | Roots | 16 B × R: `u32 objectIndex; u8 kind; u8 0; u16 0; u32 managedThreadId; u32 descriptionId` |
| 12 | ValueOffset | u32 × N into Values, `0xFFFFFFFF` = none; absent without previews |
| 13 | Values | records `u32 length; u16 bytes; payload`. String: `u64 hash` + UTF-8 preview, `length` = chars. Object: one u64 per field (first 256; 64 before Agent 06). Array: up to 16 elements, `length` = element count. A reference slot holds the target index, `u64::MAX` = null, `u32::MAX` = not in the snapshot |
| 14 | BaseTypes | optional (Agent 06): u32 × T string ids of the `\n`-joined base class names, nearest first. Absent in older files; the version stays 1 |

Per object: 22 bytes + 4 per preview offset (26) + 4 per edge, plus previews.

Root kinds: 1 static (description = `Namespace.Type.field`), 2 thread static, 3 stack (`local in Type.Method`),
4 strong handle, 5 pinned handle, 6 finalizer queue, 7 other. One object can have several roots.

### For Agent 06 (retention paths, dominators)
* Children of `i`: `Edges[FirstEdge[i] .. FirstEdge[i+1])`. Build predecessors with one counting pass over `Edges`.
* Virtual root = all root objects **plus** all frozen objects. `SnapshotBuilder.Reachable` is the reference BFS.
* Statics are rooted twice: directly (kind 1 with a field name) and through the runtime's `object[]` buckets (handle
  roots). Start the path search from named roots first (static > thread static > stack > pinned > strong > finalizer),
  so a path reads "static `Keep.Items`", not "object[]". For dominators the duplicate edge means a static's object is
  dominated by the virtual root — correct, but retained size of a static is the dominator subtree of its value.
* Unreachable objects (garbage flag) have no dominator: skip them.
* 2 M objects with 6 M edges need ~40 MB of int arrays for a Lengauer–Tarjan/Cooper pass on top of the columns.

## 6. Protocol
`snapshot.take / list / delete / rename`, `heap.summary / types / instances / object / diff / trend`, events
`snapshot.progress` (`collect, capture, objects, references, roots, reachability, write`; `percent` is only meaningful
in `references`) and `snapshot.saved`. Shapes: `HeapMessages.cs` = `protocol.ts`; goldens `golden/heap-view.*.json`.

## 7. Measured (sandbox: Linux x64, 2 CPUs, 2 GB, .NET 10 host, `dump` source)
| Case | Result |
|---|---|
| `AllocCount` .NET 10 (30 k objects, 39 k edges) | pause 101–126 ms, forced GC 1–2 ms, file 3.2 MB |
| real host, 500 546 objects | 2.2–3.2 s, pause 157–177 ms, file 23 MB, **host peak 132 MB** |
| real host, 2 000 513 objects | 4.9 s, pause 216 ms, forced GC 48 ms, file 86 MB, **host peak 190 MB** (budget 450) |
| synthetic 2 M objects, 6 M edges | build 2.8 s, +205 MB in the test process, file 114 MB, query host peak 88 MB |

Peaks are the host process only; `createdump` runs inside the target and is not counted.

✅ Known answers on Linux (.NET 8 and 10 targets): exactly 10 000 `LeakItem` of 32 bytes; diff +1 000 = +32 000 bytes;
1 000 unreachable `DeadItem` flagged without collecting and gone after it; static root `Keep.Items`.
✅ CI Windows job (run 51908210847): the same known answers with `pss` and `dump`; a real WPF leak (20 `LeakyWindow`,
root `Theme.Changed`). Pause on that runner: `pss` 1.8–5.9 ms, `dump` 0.9–4.8 s; `pss` host peak 99 MB at 511 k objects.
⏭ Not tested at all: a real Windows desktop, x86 targets, .NET 6/9/11, Server GC, single-file apps.

**Sidecar `heap.kdom`** (dominator cache, counts in the quota, rebuilt when stale): `"KDOM"`, u32 version 1, i32 N,
u32 header CRC of the `.kheap`, u32 payload CRC, then i32 idom[N] (-1 super-root, -2 unreachable) and u64 retained[N].

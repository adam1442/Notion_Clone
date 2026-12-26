# Handoff 05 → Agent 06

Branch from `agent/profiler-05-heap-snapshots`. Read `HEAP_SNAPSHOT.md` (especially §5 "For Agent 06").

## Summary
The host can snapshot a running .NET 6+ app (tested on 8 and 10), store its object graph in `.kheap`, and answer type,
instance, field, diff and trend queries. **No UI. No retention paths or retained sizes yet** — the file has what they
need.

## File map (added)
```
tools/ProfilerHost.Core/Heap/   KHeap (format, writer, reader), HeapSource (interfaces), ClrMdSource (only ClrMD),
                                SnapshotBuilder (+ Reachable BFS), HeapViews, HeapMessages, SnapshotService
tools/ProfilerHost.Tests/       HeapFormatTests, HeapSnapshotTests, HeapGoldenTests, SyntheticCapture,
                                golden/heap-view.*.json
src/features/profiler/host/heapQueries.ts, insights/heapHeadlines.ts
tests/profiler/heapQueries.test.ts
docs/profiler/HEAP_SNAPSHOT.md, LEAK_WORKFLOW.md
```
Changed: `HostService` (routes, `env.check { pid }`), `SessionStore.EnforceQuota` (quick snapshots), `ProfilerHost.csproj`
(unused DLLs), `Messages`/`Errors` (+3 codes), `protocol.ts`, `strings.ts`, fixture `AllocCount`
(`--grow --garbage --bulk`).

## Contracts others rely on
* `new HeapQueries(client, { sessionsDir, workspaceKey, sessionId? })`: `take(pid, options, { signal, onProgress })`,
  `list, remove, rename, summary, types, instances, object, diff, trend`.
* Pass `userModules` (solution assembly names) for "your code".
* The UI must show: that a snapshot pauses the app (and more with "collect first"), `partial` + `partialReason`,
  `valuesTruncated`, and that `E_LOW_MEMORY`/`E_LOW_DISK` can be retried with `force` or `mode: "types"`.
* `diffHeadlines(rows)` gives the plain-language lines; wizard text is in `LEAK_WORKFLOW.md`.
* `.kheap` changes need a new `KHeapFormat.Version`. Regenerate goldens:
  `KK_WRITE_GOLDEN=1 dotnet test tools/ProfilerHost.Tests --filter HeapGoldenTests`.

## Run tests
```bash
export DOTNET_ROOT=$HOME/.dotnet PATH=$HOME/.dotnet:$PATH     # SDK 10 + runtime 8
dotnet test tools/ProfilerHost.Tests -c Release -m:1 -p:UseSharedCompilation=false        # ≈ 3.5 min
dotnet test tools/ProfilerHost.Tests -c Release -m:1 --filter FullyQualifiedName~Heap     # ≈ 25 s
NODE_OPTIONS=--max-old-space-size=1536 npx tsc --noEmit
npx vitest run src/features/profiler tests/profiler tests/registries.golden.test.ts
```

## Known bugs and limits
`STATE.md` ▸ Agent 05. Most important: not tried on a real Windows desktop; single-file apps very likely unsupported;
no snapshot while recording; **Linux CI is intermittently red from older CPU tests** (also on the unchanged Agent 04
branch: run 51909724861) — rerun with `node scripts/gh-ci.mjs dispatch ci-check.yml <branch>`, or harden them first.

## TODO for Agent 06, in order
1. `heap.paths { snapshotId, address }`: multi-source BFS over predecessors, roots ordered static > thread static >
   stack > pinned > strong > finalizer (HEAP_SNAPSHOT.md §5). Skip garbage.
2. Dominator tree + retained size; add `retainedBytes` to `HeapTypeRow`; cache next to `heap.kheap` (counts in quota).
3. Leak heuristics on the fixtures (`StaticEventLeak`: 500 × `Subscriber` via `Publisher.Changed`; WPF: 20 ×
   `LeakyWindow` via `Theme.Changed`): delegate `_target`/`_invocationList` are visible through `heap.object`. Label
   **Suspected**.
4. Field names for paths: edges carry no field name; recover it from the value slots (same order as the type's fields)
   for the few objects on a path.

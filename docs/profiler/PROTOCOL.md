# Profiler protocol, version 1

Between `ProfilerHostClient` (TS) and `ProfilerHost` (C#). Sources: `src/features/profiler/host/protocol.ts`,
`tools/ProfilerHost.Core/Protocol/`, shared examples `tools/ProfilerHost.Tests/golden/*.json` (tested by both sides).
Each message type below is **[built]** or **[planned]**. Planned types answer `E_NOT_IMPLEMENTED`; the planned shapes
are the contract to implement. Change them only together with this file, both languages and the golden files.

## Framing
* UTF-8 (no BOM), one JSON object per line ending in `\n` (`\r\n` tolerated), **≤ 1 MB per line**.
* stdin = requests, stdout = responses and events, stderr = free-text diagnostics (never parsed).
* Names camelCase. Enums are camelCase strings. Optional values are present and `null`. Times are `Ms` numbers relative
  to the recording start unless the name ends in `Utc` (ISO 8601). Sizes are bytes unless the name says `MB`.
* Paths are absolute with forward slashes.

## Envelope
```ts
type Request  = { v: 1; id: number /* > 0, unique */; type: string; params?: object };
type Response = { v: 1; id: number | null; ok: true;  result: object; error: null }
              | { v: 1; id: number | null; ok: false; result: null;   error: { code: string; message: string; hint: string } };
type Event    = { v: 1; event: string; data: object };
```
```csharp
record RequestEnvelope(int V, long Id, string Type, JsonElement? Params);
record ResponseEnvelope(int V, long? Id, bool Ok, object? Result, ErrorInfo? Error);
record EventEnvelope(int V, string Event, object? Data);
record ErrorInfo(string Code, string Message, string Hint);
```
`message` is technical and specific; `hint` is what the user should do. `id: null` = the line could not be attributed
to a request. Responses may arrive in any order.

## Versioning
`v` is the envelope version. `hello` negotiates: the client sends `protocolMin..protocolMax`, the host picks the highest
common version or fails with `E_PROTOCOL_VERSION`. Additive changes (new type, new optional field) keep the version and
are announced in `capabilities`; the client must not use a feature that is not listed. Removing or renaming anything
bumps the version. Unknown fields are ignored by receivers.

## Cancellation, concurrency, back-pressure
* `cancel {targetId}` is answered immediately with `{cancelled}`; the cancelled request then fails with `E_CANCELLED`.
  A client that times out or aborts sends `cancel` and ignores the late answer.
* ≤ 16 requests in flight (`E_BUSY`). Recording, analysis and snapshot are mutually exclusive, except
  `snapshot.take` for the process that is being recorded. A recording that ends during such a snapshot is saved at once,
  but `saved` (and the answer to `session.stop`) comes after the snapshot.
* `live.sample`: the host sends at most one per second and skips a tick while stdout is blocked; the client keeps only
  the newest undelivered sample. Gaps are normal; each sample carries `tMs` and `droppedSamples`.

## Built messages
### hello  [built]
```ts
params: { protocolMin: number; protocolMax: number; client: { name: string; version: string } }
result: { hostVersion: string; protocolVersion: number; runtimeVersion: string; arch: 'x64'|'x86'|'arm64'|'arm';
          os: 'windows'|'linux'|'macos'; pid: number; capabilities: string[] }
```
```csharp
record HelloParams(int ProtocolMin, int ProtocolMax, ClientInfo Client);
record HelloResult(string HostVersion, int ProtocolVersion, string RuntimeVersion, string Arch, string Os, int Pid, string[] Capabilities);
```
Current capabilities: `cancel`, `env.check`, `listProcesses`, `host.log`, `session.start`, `session.stop`,
`session.list`, `session.open`, `session.delete`, `live.subscribe`, `live.unsubscribe`, `analyze.start`, `query`, `symbols.resolve`.

### env.check  [built]
```ts
params?: { dataDir: string | null }              // where sessions will be written
result: { ram: { totalBytes; availableBytes; estimate: true }; disk: { path; freeBytes; totalBytes } | null;
          runtimes: { name; version; path }[]; dotnetFound: boolean; hostArch: string;
          warnings: ErrorInfo[] }                // E_LOW_MEMORY < 700 MB, E_LOW_DISK < 1 GB, E_UNSUPPORTED_RUNTIME
```
RAM comes from `GC.GetGCMemoryInfo` (rounded by the runtime). `disk: null` = unknown (e.g. UNC share).
[planned] `params.target?: { pid } | { projectPath, exePath }` → `result.target: { arch, tfm,
runtimeVersion, configuration: 'debug'|'release'|'unknown', supported: boolean }`.

### listProcesses  [built]
```ts
result: { processes: { pid; name; commandLine: string|null; arch: string|null; runtimeVersion: string|null; isHost: boolean }[];
          truncated: boolean }                   // ≤ 200 entries; commandLine ≤ 1000 chars
```
`runtimeVersion` is `null` when the process does not answer within 0.5 s or is older than .NET 6. The UI hides `isHost`.

### host.log  [built]
`params?: { limit: number|null }` (default 100) → `{ lines: { tMs; level: 'info'|'warn'|'error'; message }[]; dropped }`.
Ring buffer of 500 lines.

### cancel [built] · shutdown [built]
`cancel {targetId} → {cancelled}`. `shutdown → {}` then the process exits 0. Closing stdin does the same.

### Recording and sessions  [built]
```ts
'session.start':  { params: SessionStartParams; result: { sessionId: string; pid: number } };   // answers once events are flowing
// SessionStartParams.waitForRuntime? (attach; default false): the caller has just started the app. The host retries for
// about 5 s, while the process is alive, before it answers E_NOT_DOTNET / E_TARGET_NOT_FOUND.
type SessionStartParams = { mode: 'attach'|'launch'; pid: number|null; exePath: string|null; args: string[]|null; cwd: string|null;
  env: Record<string,string>|null; suspendOnStartup: boolean; method: 'port'|'env'|null; settings: RecordingSettings;
  sessionsDir: string /* <data>/profiler */; workspaceKey: string };
type RecordingSettings = { durationSeconds: number; maxDurationSeconds: number; bufferMB: number; maxFileMB: number; quotaMB: number;
  goals: ('cpu'|'memory'|'freeze'|'exceptions'|'startup')[]; profile: 'quick'|'cpu'|'memory'|'startup'|'full'|null;
  counterIntervalSeconds: number; networkEvents: boolean; gcSurvival: boolean };    // 0 / null = default
'session.stop':   { params: { sessionId; sessionsDir: null; workspaceKey: null }; result: { session: Session } };
'session.list':   { params: { sessionsDir; workspaceKey; offset; limit /* ≤ 200 */ }; result: { total: number; sessions: Session[] } };
'session.open':   { params: { sessionsDir; workspaceKey; sessionId }; result: { session: Session } };
'session.delete': { params: { sessionsDir; workspaceKey; sessionId }; result: {} };
```
`session.stop` also answers for a recording of this host process that already ended by itself. `sessionId` and
`workspaceKey` must be plain names (`[A-Za-z0-9._-]`, ≤ 128). Behaviour, limits and profiles: [CAPTURE.md](CAPTURE.md).

Events:
* `session.state { sessionId, state: 'starting'|'recording'|'stopping'|'saved'|'failed', elapsedMs, fileBytes,
  lostEvents: number|null, reason: ErrorInfo|null }`. `lostEvents` is `null` until the trace was read after the stop.
  A safety limit reports `E_LIMIT_REACHED` in `reason`, an app that exits `E_TARGET_EXITED`; the data is kept.
* `session.progress { sessionId, elapsedMs, fileBytes, lostEvents: null }`, once per second while recording.

Deviations from the version 1 plan (Agent 02; no client had used them): final state is `saved` (was `recorded`);
`session.start` has one flat shape; `lostEvents` is nullable; the settings gained four optional fields.

### Live counters  [built]
`live.subscribe { pid, intervalMs ≥ 1000 } → { subscriptionId }` (one per host; a new one replaces it),
`live.unsubscribe { subscriptionId } → {}`, event `live.sample { subscriptionId, tMs, droppedSamples, cpuPercent,
workingSetBytes, gcHeapBytes, allocBytesPerSec, gen0, gen1, gen2 /* collections in this interval */, exceptionsPerSec,
threadCount /* thread-pool threads */, threadPoolQueue, lockContentionsPerSec, timeInGcPercent }`; every value is
`number|null`, `null` = not provided, never 0 for unknown. `live.ended { subscriptionId, reason }` when the stream ends
without `unsubscribe`.

### Analysis  [built, CPU: Agent 03]
`analyze.start { sessionId, sessionsDir, workspaceKey } → { summary: Session }`, event
`analyze.progress { requestId, phase: 'converting'|'readingMethods'|'readingSamples'|'writing', percent|null, eventsRead }`
(at most two per second). Builds `cache/cpu.kca` once; answers at once when it is current. Sets `state: 'analyzed'`
(an `incomplete` session stays `incomplete`), `sampleCount`, `sampleIntervalMsMedian`, `lostEvents`.
Cancel with `cancel {targetId}`: the request fails at once, but the trace conversion step cannot be interrupted, so the
next heavy request can get `E_BUSY` until it returns. `analyze.cancel` stays a reserved name; clients use `cancel`.
Errors: `E_BUSY` (recording or another analysis), `E_LOW_MEMORY` (< 450 MB free), `E_LOW_DISK` (< 14 × trace size),
`E_SESSION_CORRUPT` (no, cut-off or unreadable trace).

### query  [built for CPU views]
A query for a session without a cache analyses it first (same progress events, same errors).
```ts
params: { view; sessionId; sessionsDir; workspaceKey;
          range: { fromMs; toMs } | null;  threads: number[] | null;  mode: string | null;
          sort: { key: 'exclusive'|'inclusive'|'name'|'pause'; desc } | null;  offset; limit /* 0 = 100, ≤ 500 */;
          filter: string | null;  parentId: number | null;
          samples: 'all'|'running'|null /* null = all */;  includeIdle: boolean;  myCodeOnly: boolean;
          collapseExternal: boolean;  userModules: string[]|null;  outputDirs: string[]|null;
          module: string|null;  namespacePrefix: string|null;
          points: number|null /* series buckets, null = 1000, ≤ 2000 */;  thresholdMs: number|null /* ui.freezes, null = 100 */ };
result: { view; total; offset; rows: object[]; series: Series[]|null; timeKind: 'wall';
          lostEvents: number; partial: boolean;
          summary: { samples; totalMs; totalSamples; runningSamples; waitingSamples; nativeSamples; idleSamplesHidden;
                     truncatedStacks; medianIntervalMs; durationMs; gaps: {fromMs;toMs}[]; capped } };
```
`threads` are `threadId`s. `summary.running/waiting/native` count the filtered samples by kind.

| view | rows | parameters |
|---|---|---|
| `cpu.hotspots` | `HotSpotRow` | `mode: 'self'`(default)\|`'total'`, or `sort`; `filter` = substring of namespace, name or module; `myCodeOnly`, `module`, `namespacePrefix` |
| `cpu.calltree` | `CallTreeRow`: children of `parentId` (null = roots), heaviest first | `mode: null`(top-down)\|`'bottomUp'`\|`'hotPath'` (the hottest chain below `parentId`, one row per level, not paged) |
| `cpu.callers` / `cpu.callees` | `CallTreeRow`; `parentId: null` returns the method itself, expand it for the next level | `filter` = methodId |
| `cpu.flame` | `FlameRow`, depth first; boxes too narrow are merged ("N small frames") | `limit` 0 = 2 000, ≤ 5 000; the host also keeps the line under 1 MB; `parentId` = zoom root |
| `cpu.diff` | `DiffRow` (`key`, `method`, `status` both/onlyNow/onlyBefore, self/total % before and now, `deltaSelfPercent`, `deltaTotalPercent`), sorted by \|Δ self %\| | `sessionId` = the open recording ("now"), `compareSessionId` = baseline ("before"); `offset/limit` (≤ 500), `filter` = text in the method key; shares the CPU filters (`range`, `threads`, `samples`, `myCodeOnly`…). `info` = `{ baselineSessionId, baselineTotalMs, baselineTotalSamples, nowTotalMs, nowTotalSamples }`. Methods are joined by `namespace|type|name|module` (ids differ between recordings). Percent values are shares of each recording's own total; delta = now − before in percentage points. Only one cache is in memory at a time (baseline first, then the open one stays loaded). |
| `cpu.threads` | `ThreadRow` (ignores `threads`) | |
| `cpu.lines` | `LineRow`: self time of one method by line (`line: null` = unknown) | `filter` = methodId |
| `timeline.series` | see Runtime views | `range`, `threads`, `points` |

`parentId` of a top-down row is stable for the same filter. Ids of bottom-up, callers and callees trees live only while
the host keeps that tree (4 kept): an unknown id is `E_BAD_REQUEST`, expand from the root again.

### Insights  [built, Agent 10]
`insights.list { sessionId, sessionsDir, workspaceKey, level?: 'beginner'|'advanced', snapshotId?, userModules?, outputDirs?,
suppressed?: ruleId[] }` → `{ findings, notEvaluated, health: { score, label, categories, formula }, meta }`
(golden: `golden/insights.list.response.json`). The leak rules run only when `snapshotId` is given. The Insights page and
the Overview score both use this call (`host/insightsQueries.ts` ▸ `loadInsights`). Rules: [INSIGHTS.md](INSIGHTS.md).

### Runtime views  [built, Agent 04]
Same `query` message. `result.info` is the view's summary (absent for CPU views); `result.summary` carries only
`durationMs`, `medianIntervalMs`, `gaps`, `capped` (its sample counts are 0). `partial` is also true when an event cap
was hit. Row and `info` types: `host/protocol.ts`; one golden file per view: `golden/runtime-view.<view>.json`.
Wrappers: `host/runtimeQueries.ts`. Meaning of the numbers: GC_ANALYSIS.md, UI_FREEZE.md.

| view | rows / info | series | parameters |
|---|---|---|---|
| `gc.events` | `GcEvent` / `GcInfo` (totals, p50/p95/max pause, histogram) | `gc.size.{gen0,gen1,gen2,loh,poh}`, `gc.count.gen{0,1,2}`, `gc.timeInGc` | `range`, `sort: pause` |
| `alloc.types` | `AllocTypeRow` / `AllocInfo` | `alloc.rate` | `range`, `threads`, `filter` (type) |
| `alloc.callsites` | `AllocSiteRow` (with stack) / `AllocInfo` | `alloc.rate` | `range`, `threads` |
| `alloc.large` | `LargeAllocRow` / `AllocInfo` | `alloc.rate` | `range`, `threads` |
| `exceptions.group` / `.list` | `ExceptionGroupRow` / `ExceptionRow`; `ExceptionInfo` | `exceptions` | `range`, `threads`, `filter` (type) |
| `locks.list` | `LockRow` (by call site) / `LockInfo` (per thread) | | `range`, `threads` |
| `threads.list` | `ThreadListRow` / `PoolInfo` (starvation) | `pool.threads`, `pool.active`, `pool.queue` | `range`, `threads` |
| `startup.summary` | `JitRow` (≤ 50 slowest) / `StartupInfo` | | |
| `counters.list` | `CounterRow` | | `range` |
| `counters.series` | none | one per name | `filter` = 1–16 counter names, comma separated; `range`, `points` |
| `ui.freezes` | `FreezeRow` / `FreezeInfo` | | `range`, `threads` (default: UI threads), `thresholdMs` (≥ 50) |
| `timeline.series` | none | `cpu.ui`, `cpu.pool`, `cpu.other` (running samples/s), `cpu`, `workingSet`, `gcHeap`, `gcCommitted`, `threads` (pool), `allocRate`, `exceptions`, `contentions` | `range`, `threads` (cpu.* only), `points` |
| `timeline.markers` | `MarkerRow`: `gc` (pauses), `exception`, `contention`, `freeze`, `bookmark`, `snapshot` | | `range`, paging |

All series of one answer share `t` (bucket start, ms). `v` is the largest value in the bucket; level series also have
`min`; `null` = no data. Rate series are sums per bucket ÷ bucket width.

**Session markers.** The IDE may write `<session>/markers.json`: `[{ "kind": "bookmark"|"snapshot", "startMs",
"durationMs", "count": 1, "label" }]`. `timeline.markers` includes them.

### symbols.resolve  [built]
`{ sessionId, sessionsDir, workspaceKey, methodIds /* ≤ 200 */, outputDirs|null, userModules|null } → { methods: Method[] }`
(`file`/`line` null without a matching PDB, `sourceHint` says why).

### Snapshots and heap queries  [built, Agent 05]
Details, limits and file format: `HEAP_SNAPSHOT.md`. Snapshot ids are unique per workspace; `sessionId` is optional and
only narrows the search. Refs below mean `{ sessionsDir, workspaceKey, sessionId? }`.

| Type | Params (besides refs) | Result |
|---|---|---|
| `snapshot.take` | `pid`, `name?`, `collectFirst?` (true), `mode?` full\|types, `source?` auto\|pss\|dump, `force?`, `maxObjects?`, `maxFileMB?`, `quotaMB?` (the user's disk quota; missing: no old session is deleted); `sessionId` attaches it to that session | `{ snapshot: SnapshotInfo }` |
| `snapshot.list` / `delete` / `rename` | — / `snapshotId` / `snapshotId, name` | `{ snapshots }` / `{}` / `{ snapshot }` |
| `heap.summary` | `snapshotId`, filters | snapshot, generations, root counts, string stats + top duplicates, top types |
| `heap.types` | `snapshotId`, `sort` bytes\|count\|name, `filter`, `namespacePrefix`, `myCodeOnly`, `userModules`, `minCount`, `includeGarbage`, page | `{ total, rows, totalCount, totalBytes, partial }` |
| `heap.instances` | `snapshotId`, `typeId`, page | `{ total, rows: { address, size, generation, garbage, preview } }` |
| `heap.object` | `snapshotId`, `address` (hex) | fields (first 64; arrays: first 16 elements), `text`, `length`, roots, reference count |
| `heap.diff` | `a` (older), `b`, `sort` deltaBytes\|deltaCount\|name, filters, page | rows per type, changed types only |
| `heap.trend` | `ids` (3–20, oldest first), filters, page | types whose count grows in every step |

Events: `snapshot.progress { requestId, phase, percent, objects }`, `snapshot.saved { snapshot }`. Page ≤ 500 rows.
`env.check { pid }` adds the snapshot pre-flight warnings. New errors: `E_SNAPSHOT_FAILED`, `E_SNAPSHOT_NOT_FOUND`,
`E_SNAPSHOT_CORRUPT`; also `E_LOW_MEMORY`, `E_LOW_DISK`, `E_TARGET_EXITED`, `E_ARCH_MISMATCH`, `E_BUSY`.

### Retention paths and leak analysis  [built, Agent 06]
All take the `HeapRef` of the heap queries. Semantics: `RETENTION.md`. TypeScript: `host/leakQueries.ts`.

| Type | Params | Result |
|---|---|---|
| `heap.paths` | `snapshotId` + one of `typeId`, `objectIndex`, `address`; `maxPaths?` (3, ≤ 20), `maxDepth?` (64, 4–256) | `{ typeId, type, instances, sampled (≤ 500), unreached, groups: PathGroup[], partial, notes }`. For a type, groups are equal chains with their count in the sample |
| `heap.dominators` | `snapshotId`, `parent?` (object index) or `address?`, `typeId?` (open a type group), page | `{ total, rows: {kind object\|type, objectIndex, …, retainedBytes, percent, hasChildren, label}[], reachableBytes, partial, partialReason }` |
| `heap.retainedByType` | `snapshotId`, filters, page | per type `count, bytes, retainedBytes?, percent?` sorted by retained |
| `heap.topRetained` | `snapshotId`, `myCodeOnly?`, page | same shape as `heap.dominators` |
| `heap.leakCandidates` | `ids` (2–20, oldest first), `minGrowthCount?` (10), `minGrowthBytes?` (4096), page (20, ≤ 100) | `{ total, rows: LeakCandidate[], snapshots, onlyTwoSnapshots, thresholds, partial, notes }`; `topPath` for the first 10 rows |
| `heap.findings` | `snapshotId`, `a?` (older baseline), `userModules?` | `{ findings: HeapFinding[] (≤ 50), partial, notes }`; every finding has `suspected: true` |

Event: `heap.progress { requestId, phase: dominators\|rules, percent }`. These queries take the heavy-work gate
(`E_BUSY` during a recording, snapshot or CPU analysis) and can be cancelled. There is no `E_PARTIAL` error: a result
that had to be cut says `partial` + `partialReason`. A type-only snapshot answers `E_BAD_REQUEST`.

## Errors
Codes and hints: `golden/errors.json` (= `Errors.cs` = `ERROR_HINTS`; tests keep them equal).

| Code | Meaning |
|---|---|
| `E_BAD_REQUEST` `E_UNKNOWN_TYPE` `E_NOT_IMPLEMENTED` `E_PROTOCOL_VERSION` `E_TOO_LARGE` | protocol |
| `E_BUSY` `E_CANCELLED` `E_TIMEOUT` `E_INTERNAL` | execution (`E_TIMEOUT` is raised by the client) |
| `E_DISABLED` `E_NOT_TRUSTED` `E_HOST_MISSING` `E_HOST_EXITED` | raised by the client |
| `E_TARGET_NOT_FOUND` `E_TARGET_EXITED` `E_NOT_DOTNET` `E_ACCESS_DENIED` `E_ARCH_MISMATCH` `E_UNSUPPORTED_RUNTIME` | target |
| `E_LOW_MEMORY` `E_LOW_DISK` `E_LIMIT_REACHED` | resources |
| `E_SESSION_NOT_FOUND` `E_SESSION_CORRUPT` `E_PARTIAL` | data |

`E_PARTIAL` is for a request that cannot return anything useful. A usable but incomplete result is `ok: true` with
`partial: true`.

## Size limits
Line ≤ 1 MB (an oversized request is discarded with `E_TOO_LARGE`, id null; an oversized response is replaced by
`E_TOO_LARGE` with its id). Page ≤ 500 rows, series ≤ 2 000 points, strings ≤ 2 000 chars. Heap graphs and traces never
cross the pipe.


### Changes by Agent 08
* New `query` view `cpu.diff` and new optional `QueryParams.compareSessionId` (golden `query.request.json` updated).
* `FlameRow` gained `category` (`user` / `framework` / `wait` / `gc` / `other`) and `selfMs` (golden `cpu-view.flame.json` updated). `wait` = the frame's own samples are mostly waiting/native; `other` = merged small frames.

# Profiler data model

Wire and file shapes (TypeScript notation; C# records mirror them in camelCase). Planned unless stated otherwise.
Rules: every duration says what it measures (`timeKind`); estimates carry `estimate: true`; unknown = `null`, never 0;
ids are integers that are stable within one session.

```ts
type TimeKind = 'wall' | 'cpu';           // v1 EventPipe sampling yields 'wall' only. 'cpu' is reserved for a measured CPU source.
type Range = { fromMs: number; toMs: number };

type Session = {                        // BUILT (Store/SessionStore.cs; TS: host/protocol.ts)
  sessionId: string; schema: 1; createdUtc: string; recordingStartedUtc?: string|null /* trace start; atMs counts from it (older: createdUtc) */; title: string;
  state: 'recording' | 'saved' | 'analyzed' | 'incomplete' | 'failed';
  mode: 'attach' | 'launch'; profile: 'quick'|'cpu'|'memory'|'startup'|'full';
  target: { pid: number; name: string; commandLine: string|null; exePath: string|null; arch: string|null;
            tfm: string|null; runtimeVersion: string|null; configuration: 'debug'|'release'|'unknown' };
  settings: RecordingSettings;            // PROTOCOL.md
  providers: string[];                    // Name:0xKeywords:Level[:args] actually enabled
  durationMs: number; fileBytes: number;
  sampleCount: number|null; sampleIntervalMsMedian: number|null;   // filled by analysis, measured from timestamps
  lostEvents: number|null /* null = unknown */; partial: boolean; truncated: boolean;
  limitHit: 'duration'|'fileSize'|'targetExited'|null; reason: ErrorInfo|null; warnings: ErrorInfo[];
  hostPeakWorkingSetBytes: number|null; hostVersion: string; protocolVersion: number;
  goals: string[]; snapshotIds: string[];
};
// configuration: 'debug' = the entry assembly's DebuggableAttribute disables the optimiser; 'release' otherwise.

type Series = { id: 'cpu'|'workingSet'|'gcHeap'|'allocRate'|'exceptions'|'threads'|'gcPause'|'uiBusy';
                unit: '%'|'bytes'|'bytes/s'|'count'|'count/s'|'ms'; label: string; estimate: boolean;
                t: number[]; v: (number|null)[] };            // ≤ 2 000 points; min/max preserving down-sampling

type Method = { methodId: number; name: string /* friendly */; typeName: string; namespace: string; module: string;
                token: number|null; isUserCode: boolean; file: string|null; line: number|null;
                rawName: string; isGenerated: boolean; sourceHint: string|null };
// CPU rows are BUILT: the exact shapes (with nativeSamples, percentSelf, ThreadRow, LineRow, CpuSummary) are in
// src/features/profiler/host/protocol.ts and golden/cpu-view.*.json. They replace CallTreeNode/HotSpot/FlameRow below
// where they differ.

type CallTreeNode = { id: number; parentId: number|null; methodId: number; method: Method;
  inclusiveSamples: number; exclusiveSamples: number;
  inclusiveMs: number; exclusiveMs: number; timeKind: TimeKind;
  waitSamples: number;                    // samples whose leaf is a known wait (sleep, lock, I/O): shown as waiting, estimate
  percentOfTotal: number; childCount: number; recursive: boolean };
// Recursion: a method counts once per sample in "total by method" views, so no value exceeds 100 %.

type HotSpot = Omit<CallTreeNode, 'parentId'|'childCount'|'recursive'>;
type FlameRow = { id: number; depth: number; startFraction: number; widthFraction: number; methodId: number|null;
                  name: string; samples: number; ms: number; merged: number };  // merged > 0 = "N small frames"

type GcEvent = { index: number; startMs: number; pauseMs: number; generation: 0|1|2; reason: string;
                 type: 'blocking'|'background'; compacting: boolean|null;
                 heapBeforeBytes: number|null; heapAfterBytes: number|null; lohAfterBytes: number|null };
type ExceptionGroup = { id: number; typeName: string; message: string /* first, truncated */; count: number;
                        firstMs: number; lastMs: number; topMethod: Method|null };
type LockStat = { id: number; contentions: number; totalWaitMs: number; maxWaitMs: number; method: Method|null;
                  ownerThreadId: number|null };
type ThreadInfo = { threadId: number; name: string|null; isUi: boolean /* suspected */; isThreadPool: boolean;
                    startMs: number; endMs: number|null; samples: number; waitSamples: number };
type AllocStat = { typeName: string; sampledBytes: number; samples: number; estimate: true; topMethod: Method|null };
type UiFreeze = { id: number; startMs: number; durationMs: number; resolutionMs: number; threadId: number;
                  culprit: Method|null; kind: 'busy'|'sleep'|'syncOverAsync'|'syncIo'|'lock'|'unknown'; suspected: true };

type Finding = { id: string; ruleId: string /* INSIGHTS.md */; severity: 'problem'|'warning'|'info'|'healthy';
  confidence: 'measured'|'suspected'; title: string; what: string; why: string; fix: string;
  evidence: { label: string; value: string }[]; range: Range|null; method: Method|null;
  view: string|null /* query view that proves it */; learnMoreUrl: string|null };

// Built shape: SnapshotInfo and the Heap*Row types in host/protocol.ts (HEAP_SNAPSHOT.md). The sketch below is history.
type Snapshot = { snapshotId: string; sessionId: string; takenUtc: string; atMs: number|null; pid: number;
  objectCount: number; totalBytes: number; reachableBytes: number|null; partial: boolean; partialReason: string|null;
  pauseMs: number; fileBytes: number };
type TypeStat = { typeId: number; typeName: string; module: string; count: number; shallowBytes: number;
                  retainedBytes: number|null; isUserType: boolean; generation2Count: number|null };
type DiffRow = { typeName: string; countBefore: number; countAfter: number; countDelta: number;
                 bytesBefore: number; bytesAfter: number; bytesDelta: number };
type RetentionPath = { rootKind: 'static'|'stack'|'handle'|'pinned'|'finalizer'|'other'; rootName: string|null;
  steps: { typeName: string; objectId: string /* hex address */; field: string|null }[];
  objectsOnPath: number; truncated: boolean;
  leakKind: 'eventHandler'|'dispatcherTimer'|'staticReference'|'windowNotCollected'|null; suspected: boolean };
type DominatorNode = { id: number; parentId: number|null; typeName: string; objectId: string|null; count: number;
                       retainedBytes: number; childCount: number };
```
`ProcessEntry`, `EnvCheckResult` and `ErrorInfo` are **built**: see `host/protocol.ts`.

## `cache/cpu.kca` (built)
Little-endian, written atomically, rebuilt when missing, damaged, another version or older than the trace.
`"KCA1"`, version, JSON meta (duration, median interval, counts, lost, gaps, threads, build time, peak memory) ·
string table · method table (6 string ids, token, PDB guid, framework flag) · stack trie (parent, method, flags; parents
precede children) · sample count · samples sorted by time, 20 bytes each
(`timeUs u32, weightUs u32, node i32, ilOffset i32, thread u16, kind u8, flags u8`). Tables are loaded; samples are read
in 320 KB blocks, with a binary search for the range start.

## Event cache `cache/events.kev` (Agent 04)
Built in the same `analyze` pass as `cpu.kca`; rebuilt together when either is missing, older than the trace, or of
another version. Layout: magic `KEV1`, version, JSON header (`EventHeader`: strings, GCs, pauses, pool adjustments,
slowest JIT methods, assembly loads, counters, totals), then three length-prefixed arrays of packed structs:
`ExceptionRecord` (28 B), `ContentionRecord` (32 B), `AllocationRecord` (45 B). Stacks are node ids of the trie in
`cpu.kca` (event-only nodes have no samples and do not show in CPU views).
Caps: 100 000 exceptions, 100 000 contentions, 300 000 allocation samples, 20 000 GCs / pauses / strings; hitting one
sets `partial`. Times are ms from the start of the trace.
The `Series` ids and row shapes of the runtime views replace `GcEvent`, `ExceptionGroup`, `LockStat`, `ThreadInfo`,
`AllocStat` and `UiFreeze` sketched above: see `host/protocol.ts` and PROTOCOL.md ▸ Runtime views.

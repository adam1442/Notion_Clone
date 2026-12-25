# Profiler data model

Wire and file shapes (TypeScript notation; C# records mirror them in camelCase). Planned unless stated otherwise.
Rules: every duration says what it measures (`timeKind`); estimates carry `estimate: true`; unknown = `null`, never 0;
ids are integers that are stable within one session.

```ts
type TimeKind = 'wall' | 'cpu';           // v1 EventPipe sampling yields 'wall' only. 'cpu' is reserved for a measured CPU source.
type Range = { fromMs: number; toMs: number };

type Session = {                        // BUILT (Store/SessionStore.cs; TS: host/protocol.ts)
  sessionId: string; schema: 1; createdUtc: string; title: string;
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

type Method = { methodId: number; name: string; typeName: string; namespace: string; module: string; token: number|null;
                isUserCode: boolean; file: string|null; line: number|null };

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

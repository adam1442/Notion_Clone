import type { InsightsParams, InsightsResult } from './insightsQueries';
/**
 * Wire contract of docs/profiler/PROTOCOL.md (protocol version 1). The C# mirror is
 * tools/ProfilerHost.Core/Protocol. Both sides are tested against tools/ProfilerHost.Tests/golden/*.json.
 */
export const PROTOCOL_VERSION = 1;
export const MIN_PROTOCOL_VERSION = 1;
export const MAX_LINE_BYTES = 1024 * 1024;

export interface ErrorInfo { code: string; message: string; hint: string }

export interface HelloParams { protocolMin: number; protocolMax: number; client: { name: string; version: string } }
export interface HelloResult { hostVersion: string; protocolVersion: number; runtimeVersion: string; arch: string; os: 'windows' | 'linux' | 'macos'; pid: number; capabilities: string[] }

export interface EnvCheckParams { dataDir: string | null; /** adds the heap-snapshot pre-flight warnings for this process */ pid?: number }
export interface RamInfo { totalBytes: number; availableBytes: number; estimate: boolean }
export interface DiskInfo { path: string; freeBytes: number; totalBytes: number }
export interface RuntimeInfo { name: string; version: string; path: string }
export interface EnvCheckResult { ram: RamInfo; disk: DiskInfo | null; runtimes: RuntimeInfo[]; dotnetFound: boolean; hostArch: string; warnings: ErrorInfo[] }

export interface ProcessEntry { pid: number; name: string; commandLine: string | null; arch: string | null; runtimeVersion: string | null; isHost: boolean }
export interface ListProcessesResult { processes: ProcessEntry[]; truncated: boolean }

export interface HostLogParams { limit: number | null }
export interface LogLine { tMs: number; level: 'info' | 'warn' | 'error'; message: string }
export interface HostLogResult { lines: LogLine[]; dropped: number }

export interface CancelParams { targetId: number }
export interface CancelResult { cancelled: boolean }
export type EmptyResult = Record<string, never>;

export type CaptureProfileId = 'quick' | 'cpu' | 'memory' | 'startup' | 'full';
export type RecordingGoal = 'cpu' | 'memory' | 'freeze' | 'exceptions' | 'startup';
/** 0 = use the default. `durationSeconds: 0` records until stop or `maxDurationSeconds`. */
export interface RecordingSettings { durationSeconds: number; maxDurationSeconds: number; bufferMB: number; maxFileMB: number; quotaMB: number; goals: RecordingGoal[]; profile: CaptureProfileId | null; counterIntervalSeconds: number; networkEvents: boolean; gcSurvival: boolean }
export interface SessionStartParams {
  mode: 'attach' | 'launch'; pid: number | null; exePath: string | null; args: string[] | null; cwd: string | null; env: Record<string, string> | null;
  /** Attach only: the IDE has just started the app, so the host waits a few seconds for its runtime. */
  waitForRuntime?: boolean;
  suspendOnStartup: boolean; method: 'port' | 'env' | null; settings: RecordingSettings; sessionsDir: string; workspaceKey: string;
}
export interface SessionStartResult { sessionId: string; pid: number }
export interface SessionRefParams { sessionId: string; sessionsDir: string | null; workspaceKey: string | null }
export interface SessionListParams { sessionsDir: string; workspaceKey: string; offset: number; limit: number }
export interface TargetInfo { pid: number; name: string; commandLine: string | null; exePath: string | null; arch: string | null; tfm: string | null; runtimeVersion: string | null; configuration: 'debug' | 'release' | 'unknown' }
export type SessionState = 'recording' | 'saved' | 'analyzed' | 'incomplete' | 'failed';
/** session.json. `null` = unknown, never 0. */
export interface Session {
  /** When the trace started; missing or null in sessions of older versions. */
  recordingStartedUtc?: string | null;
  sessionId: string; schema: number; createdUtc: string; title: string; state: SessionState; mode: 'attach' | 'launch'; profile: CaptureProfileId;
  target: TargetInfo; settings: RecordingSettings; providers: string[]; durationMs: number; fileBytes: number;
  sampleCount: number | null; sampleIntervalMsMedian: number | null; lostEvents: number | null; partial: boolean; truncated: boolean;
  limitHit: 'duration' | 'fileSize' | 'targetExited' | null; reason: ErrorInfo | null; warnings: ErrorInfo[];
  hostPeakWorkingSetBytes: number | null; hostVersion: string; protocolVersion: number; goals: RecordingGoal[]; snapshotIds: string[];
}
export interface SessionResult { session: Session }
export interface SessionListResult { total: number; sessions: Session[] }
export interface LiveSubscribeParams { pid: number; intervalMs: number }
export interface LiveSubscribeResult { subscriptionId: string }
export interface LiveUnsubscribeParams { subscriptionId: string }

export interface SessionStateEvent { sessionId: string; state: 'starting' | 'recording' | 'stopping' | 'saved' | 'failed'; elapsedMs: number; fileBytes: number; lostEvents: number | null; reason: ErrorInfo | null }
export interface SessionProgressEvent { sessionId: string; elapsedMs: number; fileBytes: number; lostEvents: number | null }
export interface LiveSample {
  subscriptionId: string; tMs: number; droppedSamples: number; cpuPercent: number | null; workingSetBytes: number | null; gcHeapBytes: number | null;
  allocBytesPerSec: number | null; gen0: number | null; gen1: number | null; gen2: number | null; exceptionsPerSec: number | null;
  threadCount: number | null; threadPoolQueue: number | null; lockContentionsPerSec: number | null; timeInGcPercent: number | null;
}
export interface LiveEndedEvent { subscriptionId: string; reason: ErrorInfo | null }

/** `wall` = sample time from a wall-clock sampler. v1 never measures CPU time. */
export type TimeKind = 'wall' | 'cpu';
/** `all` = every sample (wall-clock estimate); `running` = samples in managed code only (a CPU-like estimate). */
export type SampleFilter = 'all' | 'running';
export type CpuView = 'cpu.hotspots' | 'cpu.diff' | 'cpu.calltree' | 'cpu.callers' | 'cpu.callees' | 'cpu.flame' | 'cpu.threads' | 'cpu.lines' | 'timeline.series';
/** Views over runtime events (PROTOCOL.md ▸ Runtime views). */
export type RuntimeView =
  | 'gc.events' | 'alloc.types' | 'alloc.callsites' | 'alloc.large' | 'exceptions.group' | 'exceptions.list' | 'locks.list'
  | 'threads.list' | 'startup.summary' | 'counters.list' | 'counters.series' | 'ui.freezes' | 'timeline.series' | 'timeline.markers';
export type QueryView = CpuView | RuntimeView;
export interface TimeRange { fromMs: number; toMs: number }
export interface QueryParams {
  view: QueryView; sessionId: string; sessionsDir: string; workspaceKey: string; range: TimeRange | null; threads: number[] | null;
  mode: string | null; sort: { key: 'exclusive' | 'inclusive' | 'name' | 'pause'; desc: boolean } | null; offset: number; limit: number; filter: string | null; parentId: number | null;
  samples: SampleFilter | null; includeIdle: boolean; myCodeOnly: boolean; collapseExternal: boolean; userModules: string[] | null; outputDirs: string[] | null;
  module: string | null; namespacePrefix: string | null;
  /** Buckets of a time series (null = 1 000, ≤ 2 000). */
  points: number | null;
  /** `ui.freezes` only (null = 100 ms). */
  thresholdMs: number | null;
  /** `cpu.diff` only: the recording to compare with (the "before"); `sessionId` is the open one ("now"). */
  compareSessionId: string | null;
}
export interface Method { methodId: number; name: string; typeName: string; namespace: string; module: string; token: number | null; isUserCode: boolean; file: string | null; line: number | null; rawName: string; isGenerated: boolean; sourceHint: string | null }
export interface HotSpotRow { id: number; methodId: number; method: Method; inclusiveSamples: number; exclusiveSamples: number; inclusiveMs: number; exclusiveMs: number; timeKind: TimeKind; waitSamples: number; nativeSamples: number; percentOfTotal: number; percentSelf: number }
export interface CallTreeRow extends HotSpotRow { parentId: number | null; childCount: number; recursive: boolean }
/** How a flame frame is coloured: your code, framework code, waiting/native, garbage collector, or merged small frames. */
export type FlameCategory = 'user' | 'framework' | 'wait' | 'gc' | 'other';
export interface FlameRow { id: number; depth: number; startFraction: number; widthFraction: number; methodId: number | null; name: string; samples: number; ms: number; merged: number; category: FlameCategory; selfMs: number }
export interface ThreadRow { threadId: number; role: string; isUi: boolean; uiConfidence: 'high' | 'medium' | null; isThreadPool: boolean; isMain: boolean; startMs: number; endMs: number; samples: number; waitSamples: number; nativeSamples: number; idleSamples: number; ms: number; runningMs: number }
/** `cpu.diff`: change = Now − Before, in percentage points of each recording's own total. */
export interface DiffRow {
  key: string; method: Method; status: 'both' | 'onlyNow' | 'onlyBefore';
  selfPercentBefore: number; selfPercentNow: number; deltaSelfPercent: number; selfMsBefore: number; selfMsNow: number;
  totalPercentBefore: number; totalPercentNow: number; deltaTotalPercent: number;
}
export interface DiffInfo { baselineSessionId: string; baselineTotalMs: number; baselineTotalSamples: number; nowTotalMs: number; nowTotalSamples: number }
export interface LineRow { file: string | null; line: number | null; samples: number; ms: number; percentOfMethod: number }
export interface Series { id: string; unit: string; label: string; estimate: boolean; t: number[]; v: (number | null)[] }
export interface CpuSummary { samples: SampleFilter; totalMs: number; totalSamples: number; runningSamples: number; waitingSamples: number; nativeSamples: number; idleSamplesHidden: number; truncatedStacks: number; medianIntervalMs: number; durationMs: number; gaps: TimeRange[]; capped: boolean }
export interface QueryResult<Row = unknown> { view: QueryView; total: number; offset: number; rows: Row[]; series: Series[] | null; timeKind: TimeKind; lostEvents: number; partial: boolean; summary: CpuSummary }
export interface AnalyzeResult { summary: Session }

/** `v` is the largest value of a bucket; `min` (level series only) the smallest. */
export interface LevelSeries extends Series { min?: (number | null)[] }
export interface RuntimeResult<Row, Info = undefined> extends Omit<QueryResult<Row>, 'series'> { series: LevelSeries[] | null; info?: Info }

export interface GcEvent {
  index: number; generation: number; reason: string; type: 'blocking' | 'background' | 'foreground'; startMs: number;
  /** GC start → end. A background GC runs mostly beside the app: this is not the pause. */
  durationMs: number;
  /** Time the app's threads were stopped. */
  pauseMs: number;
  compacting: boolean | null; promotedBytes: number | null; heapBeforeBytes: number | null; heapAfterBytes: number | null;
  /** Gen0, gen1, gen2, LOH, POH. */
  sizeBefore: number[] | null; sizeAfter: number[] | null; fragmentation: number[] | null;
}
export interface PauseBucket { fromMs: number; toMs: number | null; count: number }
export interface GcInfo { count: number; gen0: number; gen1: number; gen2: number; induced: number; totalPauseMs: number; p50PauseMs: number; p95PauseMs: number; maxPauseMs: number; timeInGcPercent: number; maxHeapBytes: number | null; committedBytes: number | null; pauseHistogram: PauseBucket[] }
export interface AllocTypeRow { id: number; typeName: string; estimatedBytes: number; estimatedCount: number | null; samples: number; percent: number; estimate: boolean; topMethod: Method | null }
export interface AllocSiteRow { id: number; method: Method | null; estimatedBytes: number; samples: number; percent: number; estimate: boolean; topType: string; stack: Method[] }
export interface LargeAllocRow { id: number; timeMs: number; typeName: string; objectBytes: number; threadId: number; method: Method | null }
export interface AllocInfo { source: 'allocationSampled' | 'allocationTick' | 'none'; estimate: boolean; estimatedBytes: number; samples: number; bytesPerSecond: number | null; capped: boolean }
export interface ExceptionGroupRow { id: number; typeName: string; message: string; count: number; firstMs: number; lastMs: number; topMethod: Method | null; file: string | null; line: number | null }
export interface ExceptionRow { id: number; timeMs: number; threadId: number; typeName: string; message: string; method: Method | null; file: string | null; line: number | null }
export interface ExceptionInfo { total: number; listed: number; groups: number; firstChance: boolean; capped: boolean }
export interface LockRow { id: number; contentions: number; totalWaitMs: number; maxWaitMs: number; method: Method | null; file: string | null; line: number | null; ownerThreadId: number | null; threads: number; estimated: boolean }
export interface LockInfo { contentions: number; totalWaitMs: number; threads: { threadId: number; contentions: number; waitMs: number }[]; capped: boolean }
export interface ThreadListRow { threadId: number; name: string | null; role: string; isUi: boolean; isThreadPool: boolean; startMs: number; endMs: number; samples: number; runningPercent: number; waitingPercent: number; nativePercent: number; lockWaitMs: number; exceptions: number }
export interface Starvation { suspected: boolean; starvationAdjustments: number; blockingAdjustments: number; maxWorkerThreads: number | null; maxQueueLength: number | null; firstMs: number | null; reason: string }
export interface PoolInfo { starvation: Starvation; threads: number }
export interface JitRow { name: string; module: string; startMs: number; durationMs: number }
export interface StartupInfo { timeToMainMs: number | null; jittedMethods: number; jitTotalMs: number | null; timedMethods: number; precompiledMethods: number | null; precompiledPercent: number | null; assembliesLoaded: number; assemblyLoadTotalMs: number | null; slowestAssemblies: { name: string; startMs: number; durationMs: number | null }[] }
export interface CounterRow { name: string; displayName: string; unit: string; points: number; min: number | null; average: number | null; max: number | null; last: number | null }
export type FreezeSeverity = 'janky' | 'freeze' | 'hang';
export type FreezeKind = 'busy' | 'sleep' | 'syncOverAsync' | 'syncIo' | 'lock' | 'gc' | 'unknown';
export interface FreezeRow { id: number; startMs: number; durationMs: number; resolutionMs: number; threadId: number; severity: FreezeSeverity; kind: FreezeKind; confidence: 'low' | 'medium' | 'high'; suspected: boolean; ongoing: boolean; culprit: Method | null; file: string | null; line: number | null; leaf: Method | null; stack: Method[]; samples: number; gcPauseMs: number; lockWaitMs: number }
export interface FreezeInfo { thresholdMs: number; janky: number; freeze: number; hang: number; startupBusyMs: number; threads: number[] }
export interface MarkerRow { kind: 'gc' | 'exception' | 'contention' | 'freeze' | 'bookmark' | 'snapshot'; startMs: number; durationMs: number; count: number; label: string }
export interface AnalyzeProgressEvent { requestId: number; phase: 'converting' | 'readingMethods' | 'readingSamples' | 'writing'; percent: number | null; eventsRead: number }
export interface SymbolsParams { sessionId: string; sessionsDir: string; workspaceKey: string; methodIds: number[]; outputDirs: string[] | null; userModules: string[] | null }
export interface SymbolsResult { methods: Method[] }

// ---- Heap snapshots (docs/profiler/HEAP_SNAPSHOT.md; C#: Heap/HeapMessages.cs) ----

export interface SnapshotTakeParams {
  pid: number; sessionsDir: string; workspaceKey: string; sessionId?: string | null; name?: string | null;
  /** Force a garbage collection in the app first (default true): only live objects, but the app pauses for it. */
  collectFirst?: boolean;
  mode?: 'full' | 'types'; source?: 'auto' | 'pss' | 'dump';
  /** Continue although the pre-flight check reports low memory or disk space. */
  force?: boolean;
  maxObjects?: number; maxFileMB?: number; quotaMB?: number;
}
export interface SnapshotInfo {
  schema: number; snapshotId: string; sessionId: string | null; name: string; takenUtc: string; atMs: number | null; pid: number;
  processName: string; runtimeVersion: string; arch: string | null; configuration: string; source: string; mode: 'full' | 'types';
  collectFirst: boolean; collected: boolean; collectMs: number | null; pauseMs: number; objectCount: number; edgeCount: number;
  typeCount: number; rootCount: number; totalBytes: number; reachableBytes: number | null; garbageObjects: number | null;
  garbageBytes: number | null;
  /** gen0, gen1, gen2, LOH, POH, frozen, unknown */
  bytesByGeneration: number[];
  partial: boolean; partialReason: string | null; unreadableObjects: number; valuesTruncated: boolean; stackRootsReliable: boolean;
  fileBytes: number; hostVersion: string; formatVersion: number;
}
export interface SnapshotResult { snapshot: SnapshotInfo }
export interface SnapshotListResult { snapshots: SnapshotInfo[] }
export interface SnapshotProgressEvent { requestId: number; phase: 'collect' | 'capture' | 'objects' | 'references' | 'roots' | 'reachability' | 'write'; percent: number; objects: number }

/** Where snapshots are looked up; without `sessionId` quick snapshots and every session are searched. */
export interface HeapRef { sessionsDir: string; workspaceKey: string; sessionId?: string | null }
export interface HeapFilter {
  offset?: number; limit?: number; sort?: 'bytes' | 'count' | 'name' | 'deltaBytes' | 'deltaCount' | null; filter?: string | null;
  namespacePrefix?: string | null; myCodeOnly?: boolean; userModules?: string[] | null; minCount?: number; includeGarbage?: boolean;
}
export type HeapParams = HeapRef & HeapFilter & {
  snapshotId?: string; a?: string; b?: string; ids?: string[]; name?: string; typeId?: number; address?: string;
};

export interface HeapTypeRow {
  typeId: number; type: string; module: string; count: number; bytes: number; percent: number; generations: number[];
  isArray: boolean; isValueType: boolean; isUserType: boolean;
}
export interface HeapTypesResult { total: number; rows: HeapTypeRow[]; totalCount: number; totalBytes: number; partial: boolean }
export interface GenerationRow { generation: number; count: number; bytes: number }
export interface RootCountRow { kind: string; count: number }
export interface DuplicateStringRow { text: string; length: number; count: number; wastedBytes: number }
export interface StringStats { count: number; bytes: number; truncated: boolean; duplicates: DuplicateStringRow[] }
export interface HeapSummaryResult { snapshot: SnapshotInfo; generations: GenerationRow[]; roots: RootCountRow[]; strings: StringStats; topTypes: HeapTypeRow[] }
export interface HeapInstanceRow { address: string; size: number; generation: number; garbage: boolean; preview: string | null }
export interface HeapInstancesResult { total: number; rows: HeapInstanceRow[] }
export interface HeapFieldRow { name: string; type: string; value: string; address: string | null }
export interface HeapRootRow { kind: string; description: string; threadId: number }
export interface HeapObjectResult {
  address: string; typeId: number; type: string; size: number; generation: number; garbage: boolean; finalizable: boolean;
  length: number | null; text: string | null; fields: HeapFieldRow[]; fieldsTruncated: boolean; referenceCount: number; roots: HeapRootRow[];
}
export interface HeapDiffRow {
  type: string; module: string; countA: number; countB: number; deltaCount: number; bytesA: number; bytesB: number; deltaBytes: number;
  isUserType: boolean;
}
export interface HeapDiffResult { total: number; rows: HeapDiffRow[]; countA: number; countB: number; bytesA: number; bytesB: number; partial: boolean }
export interface HeapTrendRow { type: string; module: string; counts: number[]; bytes: number[]; isUserType: boolean }
export interface HeapTrendResult { total: number; rows: HeapTrendRow[]; partial: boolean }

/** Request types this client can send today, with their parameter and result shapes. */
export interface Requests {
  hello: { params: HelloParams; result: HelloResult };
  'env.check': { params: EnvCheckParams; result: EnvCheckResult };
  listProcesses: { params: undefined; result: ListProcessesResult };
  'host.log': { params: HostLogParams; result: HostLogResult };
  cancel: { params: CancelParams; result: CancelResult };
  shutdown: { params: undefined; result: EmptyResult };
  'session.start': { params: SessionStartParams; result: SessionStartResult };
  'session.stop': { params: SessionRefParams; result: SessionResult };
  'session.list': { params: SessionListParams; result: SessionListResult };
  'session.open': { params: SessionRefParams; result: SessionResult };
  'session.delete': { params: SessionRefParams; result: EmptyResult };
  'live.subscribe': { params: LiveSubscribeParams; result: LiveSubscribeResult };
  'live.unsubscribe': { params: LiveUnsubscribeParams; result: EmptyResult };
  'analyze.start': { params: SessionRefParams; result: AnalyzeResult };
  query: { params: QueryParams; result: QueryResult };
  'symbols.resolve': { params: SymbolsParams; result: SymbolsResult };
  'insights.list': { params: InsightsParams; result: InsightsResult };
  'snapshot.take': { params: SnapshotTakeParams; result: SnapshotResult };
  'snapshot.list': { params: HeapRef; result: SnapshotListResult };
  'snapshot.delete': { params: HeapParams; result: EmptyResult };
  'snapshot.rename': { params: HeapParams; result: SnapshotResult };
  'heap.summary': { params: HeapParams; result: HeapSummaryResult };
  'heap.types': { params: HeapParams; result: HeapTypesResult };
  'heap.instances': { params: HeapParams; result: HeapInstancesResult };
  'heap.object': { params: HeapParams; result: HeapObjectResult };
  'heap.diff': { params: HeapParams; result: HeapDiffResult };
  'heap.trend': { params: HeapParams; result: HeapTrendResult };
  'heap.paths': { params: LeakParams; result: HeapPathsResult };
  'heap.dominators': { params: LeakParams; result: HeapDominatorResult };
  'heap.retainedByType': { params: LeakParams; result: HeapRetainedTypesResult };
  'heap.topRetained': { params: LeakParams; result: HeapDominatorResult };
  'heap.leakCandidates': { params: LeakParams; result: HeapLeakResult };
  'heap.findings': { params: LeakParams; result: HeapFindingsResult };
}
export type RequestType = keyof Requests;

/** Exact property names per shape: `satisfies` keeps them equal to the interfaces, the golden test equal to the JSON. */
const keys = <T>() => <K extends Record<keyof T, 1>>(k: K): string[] => Object.keys(k);
export const PROTOCOL_KEYS = {
  snapshotInfo: keys<SnapshotInfo>()({ schema: 1, snapshotId: 1, sessionId: 1, name: 1, takenUtc: 1, atMs: 1, pid: 1, processName: 1, runtimeVersion: 1, arch: 1, configuration: 1, source: 1, mode: 1, collectFirst: 1, collected: 1, collectMs: 1, pauseMs: 1, objectCount: 1, edgeCount: 1, typeCount: 1, rootCount: 1, totalBytes: 1, reachableBytes: 1, garbageObjects: 1, garbageBytes: 1, bytesByGeneration: 1, partial: 1, partialReason: 1, unreadableObjects: 1, valuesTruncated: 1, stackRootsReliable: 1, fileBytes: 1, hostVersion: 1, formatVersion: 1 }),
  heapSummary: keys<HeapSummaryResult>()({ snapshot: 1, generations: 1, roots: 1, strings: 1, topTypes: 1 }),
  heapTypes: keys<HeapTypesResult>()({ total: 1, rows: 1, totalCount: 1, totalBytes: 1, partial: 1 }),
  heapTypeRow: keys<HeapTypeRow>()({ typeId: 1, type: 1, module: 1, count: 1, bytes: 1, percent: 1, generations: 1, isArray: 1, isValueType: 1, isUserType: 1 }),
  heapInstanceRow: keys<HeapInstanceRow>()({ address: 1, size: 1, generation: 1, garbage: 1, preview: 1 }),
  heapObject: keys<HeapObjectResult>()({ address: 1, typeId: 1, type: 1, size: 1, generation: 1, garbage: 1, finalizable: 1, length: 1, text: 1, fields: 1, fieldsTruncated: 1, referenceCount: 1, roots: 1 }),
  heapDiff: keys<HeapDiffResult>()({ total: 1, rows: 1, countA: 1, countB: 1, bytesA: 1, bytesB: 1, partial: 1 }),
  heapDiffRow: keys<HeapDiffRow>()({ type: 1, module: 1, countA: 1, countB: 1, deltaCount: 1, bytesA: 1, bytesB: 1, deltaBytes: 1, isUserType: 1 }),
  heapTrendRow: keys<HeapTrendRow>()({ type: 1, module: 1, counts: 1, bytes: 1, isUserType: 1 }),
  helloParams: keys<HelloParams>()({ protocolMin: 1, protocolMax: 1, client: 1 }),
  helloResult: keys<HelloResult>()({ hostVersion: 1, protocolVersion: 1, runtimeVersion: 1, arch: 1, os: 1, pid: 1, capabilities: 1 }),
  envCheckResult: keys<EnvCheckResult>()({ ram: 1, disk: 1, runtimes: 1, dotnetFound: 1, hostArch: 1, warnings: 1 }),
  ram: keys<RamInfo>()({ totalBytes: 1, availableBytes: 1, estimate: 1 }),
  disk: keys<DiskInfo>()({ path: 1, freeBytes: 1, totalBytes: 1 }),
  runtime: keys<RuntimeInfo>()({ name: 1, version: 1, path: 1 }),
  processEntry: keys<ProcessEntry>()({ pid: 1, name: 1, commandLine: 1, arch: 1, runtimeVersion: 1, isHost: 1 }),
  listProcessesResult: keys<ListProcessesResult>()({ processes: 1, truncated: 1 }),
  hostLogResult: keys<HostLogResult>()({ lines: 1, dropped: 1 }),
  logLine: keys<LogLine>()({ tMs: 1, level: 1, message: 1 }),
  error: keys<ErrorInfo>()({ code: 1, message: 1, hint: 1 }),
  recordingSettings: keys<RecordingSettings>()({ durationSeconds: 1, maxDurationSeconds: 1, bufferMB: 1, maxFileMB: 1, quotaMB: 1, goals: 1, profile: 1, counterIntervalSeconds: 1, networkEvents: 1, gcSurvival: 1 }),
  sessionStartParams: keys<SessionStartParams>()({ mode: 1, pid: 1, exePath: 1, args: 1, cwd: 1, env: 1, suspendOnStartup: 1, method: 1, waitForRuntime: 1, settings: 1, sessionsDir: 1, workspaceKey: 1 }),
  targetInfo: keys<TargetInfo>()({ pid: 1, name: 1, commandLine: 1, exePath: 1, arch: 1, tfm: 1, runtimeVersion: 1, configuration: 1 }),
  session: keys<Session>()({ sessionId: 1, schema: 1, createdUtc: 1, recordingStartedUtc: 1, title: 1, state: 1, mode: 1, profile: 1, target: 1, settings: 1, providers: 1, durationMs: 1, fileBytes: 1, sampleCount: 1, sampleIntervalMsMedian: 1, lostEvents: 1, partial: 1, truncated: 1, limitHit: 1, reason: 1, warnings: 1, hostPeakWorkingSetBytes: 1, hostVersion: 1, protocolVersion: 1, goals: 1, snapshotIds: 1 }),
  sessionState: keys<SessionStateEvent>()({ sessionId: 1, state: 1, elapsedMs: 1, fileBytes: 1, lostEvents: 1, reason: 1 }),
  sessionProgress: keys<SessionProgressEvent>()({ sessionId: 1, elapsedMs: 1, fileBytes: 1, lostEvents: 1 }),
  liveSample: keys<LiveSample>()({ subscriptionId: 1, tMs: 1, droppedSamples: 1, cpuPercent: 1, workingSetBytes: 1, gcHeapBytes: 1, allocBytesPerSec: 1, gen0: 1, gen1: 1, gen2: 1, exceptionsPerSec: 1, threadCount: 1, threadPoolQueue: 1, lockContentionsPerSec: 1, timeInGcPercent: 1 }),
  liveEnded: keys<LiveEndedEvent>()({ subscriptionId: 1, reason: 1 }),
  queryParams: keys<QueryParams>()({ view: 1, sessionId: 1, sessionsDir: 1, workspaceKey: 1, range: 1, threads: 1, mode: 1, sort: 1, offset: 1, limit: 1, filter: 1, parentId: 1, samples: 1, includeIdle: 1, myCodeOnly: 1, collapseExternal: 1, userModules: 1, outputDirs: 1, module: 1, namespacePrefix: 1, points: 1, thresholdMs: 1, compareSessionId: 1 }),
  gcEvent: keys<GcEvent>()({ index: 1, generation: 1, reason: 1, type: 1, startMs: 1, durationMs: 1, pauseMs: 1, compacting: 1, promotedBytes: 1, heapBeforeBytes: 1, heapAfterBytes: 1, sizeBefore: 1, sizeAfter: 1, fragmentation: 1 }),
  gcInfo: keys<GcInfo>()({ count: 1, gen0: 1, gen1: 1, gen2: 1, induced: 1, totalPauseMs: 1, p50PauseMs: 1, p95PauseMs: 1, maxPauseMs: 1, timeInGcPercent: 1, maxHeapBytes: 1, committedBytes: 1, pauseHistogram: 1 }),
  allocTypeRow: keys<AllocTypeRow>()({ id: 1, typeName: 1, estimatedBytes: 1, estimatedCount: 1, samples: 1, percent: 1, estimate: 1, topMethod: 1 }),
  allocSiteRow: keys<AllocSiteRow>()({ id: 1, method: 1, estimatedBytes: 1, samples: 1, percent: 1, estimate: 1, topType: 1, stack: 1 }),
  largeAllocRow: keys<LargeAllocRow>()({ id: 1, timeMs: 1, typeName: 1, objectBytes: 1, threadId: 1, method: 1 }),
  allocInfo: keys<AllocInfo>()({ source: 1, estimate: 1, estimatedBytes: 1, samples: 1, bytesPerSecond: 1, capped: 1 }),
  exceptionGroupRow: keys<ExceptionGroupRow>()({ id: 1, typeName: 1, message: 1, count: 1, firstMs: 1, lastMs: 1, topMethod: 1, file: 1, line: 1 }),
  exceptionRow: keys<ExceptionRow>()({ id: 1, timeMs: 1, threadId: 1, typeName: 1, message: 1, method: 1, file: 1, line: 1 }),
  exceptionInfo: keys<ExceptionInfo>()({ total: 1, listed: 1, groups: 1, firstChance: 1, capped: 1 }),
  lockRow: keys<LockRow>()({ id: 1, contentions: 1, totalWaitMs: 1, maxWaitMs: 1, method: 1, file: 1, line: 1, ownerThreadId: 1, threads: 1, estimated: 1 }),
  lockInfo: keys<LockInfo>()({ contentions: 1, totalWaitMs: 1, threads: 1, capped: 1 }),
  threadListRow: keys<ThreadListRow>()({ threadId: 1, name: 1, role: 1, isUi: 1, isThreadPool: 1, startMs: 1, endMs: 1, samples: 1, runningPercent: 1, waitingPercent: 1, nativePercent: 1, lockWaitMs: 1, exceptions: 1 }),
  poolInfo: keys<PoolInfo>()({ starvation: 1, threads: 1 }),
  starvation: keys<Starvation>()({ suspected: 1, starvationAdjustments: 1, blockingAdjustments: 1, maxWorkerThreads: 1, maxQueueLength: 1, firstMs: 1, reason: 1 }),
  jitRow: keys<JitRow>()({ name: 1, module: 1, startMs: 1, durationMs: 1 }),
  startupInfo: keys<StartupInfo>()({ timeToMainMs: 1, jittedMethods: 1, jitTotalMs: 1, timedMethods: 1, precompiledMethods: 1, precompiledPercent: 1, assembliesLoaded: 1, assemblyLoadTotalMs: 1, slowestAssemblies: 1 }),
  counterRow: keys<CounterRow>()({ name: 1, displayName: 1, unit: 1, points: 1, min: 1, average: 1, max: 1, last: 1 }),
  freezeRow: keys<FreezeRow>()({ id: 1, startMs: 1, durationMs: 1, resolutionMs: 1, threadId: 1, severity: 1, kind: 1, confidence: 1, suspected: 1, ongoing: 1, culprit: 1, file: 1, line: 1, leaf: 1, stack: 1, samples: 1, gcPauseMs: 1, lockWaitMs: 1 }),
  freezeInfo: keys<FreezeInfo>()({ thresholdMs: 1, janky: 1, freeze: 1, hang: 1, startupBusyMs: 1, threads: 1 }),
  markerRow: keys<MarkerRow>()({ kind: 1, startMs: 1, durationMs: 1, count: 1, label: 1 }),
  queryResult: keys<QueryResult>()({ view: 1, total: 1, offset: 1, rows: 1, series: 1, timeKind: 1, lostEvents: 1, partial: 1, summary: 1 }),
  cpuSummary: keys<CpuSummary>()({ samples: 1, totalMs: 1, totalSamples: 1, runningSamples: 1, waitingSamples: 1, nativeSamples: 1, idleSamplesHidden: 1, truncatedStacks: 1, medianIntervalMs: 1, durationMs: 1, gaps: 1, capped: 1 }),
  method: keys<Method>()({ methodId: 1, name: 1, typeName: 1, namespace: 1, module: 1, token: 1, isUserCode: 1, file: 1, line: 1, rawName: 1, isGenerated: 1, sourceHint: 1 }),
  hotSpotRow: keys<HotSpotRow>()({ id: 1, methodId: 1, method: 1, inclusiveSamples: 1, exclusiveSamples: 1, inclusiveMs: 1, exclusiveMs: 1, timeKind: 1, waitSamples: 1, nativeSamples: 1, percentOfTotal: 1, percentSelf: 1 }),
  callTreeRow: keys<CallTreeRow>()({ id: 1, parentId: 1, methodId: 1, method: 1, inclusiveSamples: 1, exclusiveSamples: 1, inclusiveMs: 1, exclusiveMs: 1, timeKind: 1, waitSamples: 1, nativeSamples: 1, percentOfTotal: 1, percentSelf: 1, childCount: 1, recursive: 1 }),
  flameRow: keys<FlameRow>()({ id: 1, depth: 1, startFraction: 1, widthFraction: 1, methodId: 1, name: 1, samples: 1, ms: 1, merged: 1, category: 1, selfMs: 1 }),
  threadRow: keys<ThreadRow>()({ threadId: 1, role: 1, isUi: 1, uiConfidence: 1, isThreadPool: 1, isMain: 1, startMs: 1, endMs: 1, samples: 1, waitSamples: 1, nativeSamples: 1, idleSamples: 1, ms: 1, runningMs: 1 }),
  lineRow: keys<LineRow>()({ file: 1, line: 1, samples: 1, ms: 1, percentOfMethod: 1 }),
  series: keys<Series>()({ id: 1, unit: 1, label: 1, estimate: 1, t: 1, v: 1 }),
  analyzeProgress: keys<AnalyzeProgressEvent>()({ requestId: 1, phase: 1, percent: 1, eventsRead: 1 }),
  symbolsParams: keys<SymbolsParams>()({ sessionId: 1, sessionsDir: 1, workspaceKey: 1, methodIds: 1, outputDirs: 1, userModules: 1 }),
};

export type HostLine =
  | { kind: 'response'; id: number | null; ok: true; result: unknown }
  | { kind: 'response'; id: number | null; ok: false; error: ErrorInfo }
  | { kind: 'event'; event: string; data: unknown }
  | { kind: 'invalid'; reason: string };

/** Parses one line from the host. Never throws. */
export function parseHostLine(line: string): HostLine {
  let m: unknown;
  try { m = JSON.parse(line); } catch { return { kind: 'invalid', reason: 'not JSON' }; }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { kind: 'invalid', reason: 'not an object' };
  const o = m as Record<string, unknown>;
  if (o.v !== PROTOCOL_VERSION) return { kind: 'invalid', reason: `unsupported version ${String(o.v)}` };
  if (typeof o.event === 'string') return { kind: 'event', event: o.event, data: o.data };
  if (typeof o.ok !== 'boolean' || !(typeof o.id === 'number' || o.id === null)) return { kind: 'invalid', reason: 'neither response nor event' };
  if (o.ok) return { kind: 'response', id: o.id, ok: true, result: o.result };
  const e = o.error as Partial<ErrorInfo> | null | undefined;
  if (!e || typeof e.code !== 'string') return { kind: 'invalid', reason: 'error response without error.code' };
  return { kind: 'response', id: o.id, ok: false, error: { code: e.code, message: String(e.message ?? ''), hint: String(e.hint ?? ERROR_HINTS[e.code] ?? '') } };
}

/** Must equal golden/errors.json (and tools/ProfilerHost.Core/Protocol/Errors.cs). */
export const ERROR_HINTS: Record<string, string> = {
  E_BAD_REQUEST: 'This is a bug in the profiler. Restart the profiler and try again.',
  E_UNKNOWN_TYPE: 'The profiler and the IDE do not match. Reinstall or update Kekenik Code.',
  E_NOT_IMPLEMENTED: 'This feature is not available in this version yet.',
  E_PROTOCOL_VERSION: 'Update Kekenik Code so the IDE and the profiler have the same version.',
  E_TOO_LARGE: 'Ask for less data: choose a shorter time range or fewer rows.',
  E_BUSY: 'Wait for the current task to finish, or cancel it.',
  E_CANCELLED: 'You cancelled this task.',
  E_TIMEOUT: 'The profiler took too long. Try a shorter recording.',
  E_INTERNAL: 'Something went wrong inside the profiler. See the profiler log for details.',
  E_DISABLED: 'Turn the profiler on in Settings ▸ Tools ▸ Profiler.',
  E_NOT_TRUSTED: 'Profiling runs your project’s code. Trust this folder first.',
  E_HOST_MISSING: 'The profiler component is not installed. Set its path in Settings ▸ Tools ▸ Profiler.',
  E_HOST_EXITED: 'The profiler stopped unexpectedly. Start it again.',
  E_TARGET_NOT_FOUND: 'The app is not running any more. Start it and pick it again.',
  E_TARGET_EXITED: 'Your app closed while the profiler was reading it. Data recorded before that is kept.',
  E_NOT_DOTNET: 'Only .NET apps can be profiled.',
  E_ACCESS_DENIED: 'The app runs as another user or as administrator. Run it the same way as Kekenik Code.',
  E_ARCH_MISMATCH: 'The app and the profiler use different CPU types (x86, x64, Arm64). Build the app for the same type.',
  E_UNSUPPORTED_RUNTIME: 'Only .NET 6 or newer can be profiled. .NET Framework is not supported.',
  E_LOW_MEMORY: 'Your PC is low on memory. Close other programs and try again.',
  E_LOW_DISK: 'Your disk is almost full. Delete old profiler sessions or free some space.',
  E_LIMIT_REACHED: 'A safety limit stopped the recording. The data recorded up to that point is kept.',
  E_SESSION_NOT_FOUND: 'This session was deleted. Pick another one or record again.',
  E_SESSION_CORRUPT: 'This session file is damaged. Record again.',
  E_SNAPSHOT_FAILED: 'The memory snapshot could not be taken. Try again; see the profiler log for details.',
  E_SNAPSHOT_NOT_FOUND: 'This snapshot was deleted. Take a new one.',
  E_SNAPSHOT_CORRUPT: 'This snapshot file is damaged. Take a new one.',
  E_PARTIAL: 'Only part of the data could be read, so some numbers are incomplete.',
};

// ---- Retention paths and leak analysis (docs/profiler/RETENTION.md; C#: Heap/AnalysisMessages.cs) ----
export type LeakParams = HeapParams & {
  objectIndex?: number; maxPaths?: number; maxDepth?: number; parent?: number; minGrowthCount?: number; minGrowthBytes?: number;
};
export type Confidence = 'low' | 'medium' | 'high';
export type RootKind = 'static' | 'threadStatic' | 'stack' | 'strongHandle' | 'pinnedHandle' | 'finalizer' | 'other';
/** `field` / `index` say how the previous hop refers to this object; `repeat` collapses a chain of the same link. */
export interface PathHop {
  objectIndex: number; address: string; typeId: number; type: string; field: string | null; index: number | null;
  shallowBytes: number; retainedBytes: number | null; repeat: number;
}
export interface PathGroup {
  signature: string; count: number; rootKind: RootKind; root: string; mayBeConservative: boolean; truncated: boolean;
  hops: PathHop[]; friendlySteps: string[];
}
export interface HeapPathsResult { typeId: number; type: string; instances: number; sampled: number; unreached: number; groups: PathGroup[]; partial: boolean; notes: string[] }
export interface HeapDominatorRow {
  kind: 'object' | 'type'; objectIndex: number | null; address: string | null; typeId: number; type: string; count: number;
  shallowBytes: number; retainedBytes: number; percent: number; hasChildren: boolean; label: string;
}
export interface HeapDominatorResult { total: number; rows: HeapDominatorRow[]; reachableBytes: number; partial: boolean; partialReason: string | null }
export interface HeapRetainedTypeRow { typeId: number; type: string; module: string; count: number; bytes: number; retainedBytes: number | null; percent: number | null; isUserType: boolean }
export interface HeapRetainedTypesResult { total: number; rows: HeapRetainedTypeRow[]; reachableBytes: number; partial: boolean; partialReason: string | null }
export interface LeakCandidate {
  typeId: number; type: string; module: string; counts: number[]; bytes: number[]; growthCount: number; growthBytes: number;
  retainedGrowthBytes: number | null; confidence: Confidence; suspected: boolean; isUserType: boolean; why: string; topPath: PathGroup | null;
}
export interface HeapLeakResult {
  total: number; rows: LeakCandidate[]; snapshots: number; onlyTwoSnapshots: boolean;
  thresholds: { minGrowthCount: number; minGrowthBytes: number }; partial: boolean; notes: string[];
}
export interface FindingEvidence { type: string; count: number; bytes: number; retainedBytes: number | null; path: string[]; detail: string | null }
export interface HeapFinding {
  ruleId: string; title: string; severity: 'info' | 'warning' | 'high'; confidence: Confidence; suspected: boolean; evidence: FindingEvidence[];
  whatHappened: string; whyItMatters: string; howToFix: string; codeExample: string; sourceHint: string | null; falsePositives: string;
}
export interface HeapFindingsResult { findings: HeapFinding[]; partial: boolean; notes: string[] }
export interface HeapProgressEvent { requestId: number; phase: 'dominators' | 'rules'; percent: number }

export const LEAK_KEYS = {
  paths: ['typeId', 'type', 'instances', 'sampled', 'unreached', 'groups', 'partial', 'notes'],
  group: ['signature', 'count', 'rootKind', 'root', 'mayBeConservative', 'truncated', 'hops', 'friendlySteps'],
  hop: ['objectIndex', 'address', 'typeId', 'type', 'field', 'index', 'shallowBytes', 'retainedBytes', 'repeat'],
  dominators: ['total', 'rows', 'reachableBytes', 'partial', 'partialReason'],
  dominatorRow: ['kind', 'objectIndex', 'address', 'typeId', 'type', 'count', 'shallowBytes', 'retainedBytes', 'percent', 'hasChildren', 'label'],
  retainedRow: ['typeId', 'type', 'module', 'count', 'bytes', 'retainedBytes', 'percent', 'isUserType'],
  leak: ['total', 'rows', 'snapshots', 'onlyTwoSnapshots', 'thresholds', 'partial', 'notes'],
  candidate: ['typeId', 'type', 'module', 'counts', 'bytes', 'growthCount', 'growthBytes', 'retainedGrowthBytes', 'confidence', 'suspected', 'isUserType', 'why', 'topPath'],
  findings: ['findings', 'partial', 'notes'],
  finding: ['ruleId', 'title', 'severity', 'confidence', 'suspected', 'evidence', 'whatHappened', 'whyItMatters', 'howToFix', 'codeExample', 'sourceHint', 'falsePositives'],
  evidence: ['type', 'count', 'bytes', 'retainedBytes', 'path', 'detail'],
};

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

export interface EnvCheckParams { dataDir: string | null }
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
  suspendOnStartup: boolean; method: 'port' | 'env' | null; settings: RecordingSettings; sessionsDir: string; workspaceKey: string;
}
export interface SessionStartResult { sessionId: string; pid: number }
export interface SessionRefParams { sessionId: string; sessionsDir: string | null; workspaceKey: string | null }
export interface SessionListParams { sessionsDir: string; workspaceKey: string; offset: number; limit: number }
export interface TargetInfo { pid: number; name: string; commandLine: string | null; exePath: string | null; arch: string | null; tfm: string | null; runtimeVersion: string | null; configuration: 'debug' | 'release' | 'unknown' }
export type SessionState = 'recording' | 'saved' | 'analyzed' | 'incomplete' | 'failed';
/** session.json. `null` = unknown, never 0. */
export interface Session {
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
export type CpuView = 'cpu.hotspots' | 'cpu.calltree' | 'cpu.callers' | 'cpu.callees' | 'cpu.flame' | 'cpu.threads' | 'cpu.lines' | 'timeline.series';
export interface TimeRange { fromMs: number; toMs: number }
export interface QueryParams {
  view: CpuView; sessionId: string; sessionsDir: string; workspaceKey: string; range: TimeRange | null; threads: number[] | null;
  mode: string | null; sort: { key: 'exclusive' | 'inclusive' | 'name'; desc: boolean } | null; offset: number; limit: number; filter: string | null; parentId: number | null;
  samples: SampleFilter | null; includeIdle: boolean; myCodeOnly: boolean; collapseExternal: boolean; userModules: string[] | null; outputDirs: string[] | null;
  module: string | null; namespacePrefix: string | null;
}
export interface Method { methodId: number; name: string; typeName: string; namespace: string; module: string; token: number | null; isUserCode: boolean; file: string | null; line: number | null; rawName: string; isGenerated: boolean; sourceHint: string | null }
export interface HotSpotRow { id: number; methodId: number; method: Method; inclusiveSamples: number; exclusiveSamples: number; inclusiveMs: number; exclusiveMs: number; timeKind: TimeKind; waitSamples: number; nativeSamples: number; percentOfTotal: number; percentSelf: number }
export interface CallTreeRow extends HotSpotRow { parentId: number | null; childCount: number; recursive: boolean }
export interface FlameRow { id: number; depth: number; startFraction: number; widthFraction: number; methodId: number | null; name: string; samples: number; ms: number; merged: number }
export interface ThreadRow { threadId: number; role: string; isUi: boolean; uiConfidence: 'high' | 'medium' | null; isThreadPool: boolean; isMain: boolean; startMs: number; endMs: number; samples: number; waitSamples: number; nativeSamples: number; idleSamples: number; ms: number; runningMs: number }
export interface LineRow { file: string | null; line: number | null; samples: number; ms: number; percentOfMethod: number }
export interface Series { id: string; unit: string; label: string; estimate: boolean; t: number[]; v: (number | null)[] }
export interface CpuSummary { samples: SampleFilter; totalMs: number; totalSamples: number; runningSamples: number; waitingSamples: number; nativeSamples: number; idleSamplesHidden: number; truncatedStacks: number; medianIntervalMs: number; durationMs: number; gaps: TimeRange[]; capped: boolean }
export interface QueryResult<Row = unknown> { view: CpuView; total: number; offset: number; rows: Row[]; series: Series[] | null; timeKind: TimeKind; lostEvents: number; partial: boolean; summary: CpuSummary }
export interface AnalyzeResult { summary: Session }
export interface AnalyzeProgressEvent { requestId: number; phase: 'converting' | 'readingMethods' | 'readingSamples' | 'writing'; percent: number | null; eventsRead: number }
export interface SymbolsParams { sessionId: string; sessionsDir: string; workspaceKey: string; methodIds: number[]; outputDirs: string[] | null; userModules: string[] | null }
export interface SymbolsResult { methods: Method[] }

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
}
export type RequestType = keyof Requests;

/** Exact property names per shape: `satisfies` keeps them equal to the interfaces, the golden test equal to the JSON. */
const keys = <T>() => <K extends Record<keyof T, 1>>(k: K): string[] => Object.keys(k);
export const PROTOCOL_KEYS = {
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
  sessionStartParams: keys<SessionStartParams>()({ mode: 1, pid: 1, exePath: 1, args: 1, cwd: 1, env: 1, suspendOnStartup: 1, method: 1, settings: 1, sessionsDir: 1, workspaceKey: 1 }),
  targetInfo: keys<TargetInfo>()({ pid: 1, name: 1, commandLine: 1, exePath: 1, arch: 1, tfm: 1, runtimeVersion: 1, configuration: 1 }),
  session: keys<Session>()({ sessionId: 1, schema: 1, createdUtc: 1, title: 1, state: 1, mode: 1, profile: 1, target: 1, settings: 1, providers: 1, durationMs: 1, fileBytes: 1, sampleCount: 1, sampleIntervalMsMedian: 1, lostEvents: 1, partial: 1, truncated: 1, limitHit: 1, reason: 1, warnings: 1, hostPeakWorkingSetBytes: 1, hostVersion: 1, protocolVersion: 1, goals: 1, snapshotIds: 1 }),
  sessionState: keys<SessionStateEvent>()({ sessionId: 1, state: 1, elapsedMs: 1, fileBytes: 1, lostEvents: 1, reason: 1 }),
  sessionProgress: keys<SessionProgressEvent>()({ sessionId: 1, elapsedMs: 1, fileBytes: 1, lostEvents: 1 }),
  liveSample: keys<LiveSample>()({ subscriptionId: 1, tMs: 1, droppedSamples: 1, cpuPercent: 1, workingSetBytes: 1, gcHeapBytes: 1, allocBytesPerSec: 1, gen0: 1, gen1: 1, gen2: 1, exceptionsPerSec: 1, threadCount: 1, threadPoolQueue: 1, lockContentionsPerSec: 1, timeInGcPercent: 1 }),
  liveEnded: keys<LiveEndedEvent>()({ subscriptionId: 1, reason: 1 }),
  queryParams: keys<QueryParams>()({ view: 1, sessionId: 1, sessionsDir: 1, workspaceKey: 1, range: 1, threads: 1, mode: 1, sort: 1, offset: 1, limit: 1, filter: 1, parentId: 1, samples: 1, includeIdle: 1, myCodeOnly: 1, collapseExternal: 1, userModules: 1, outputDirs: 1, module: 1, namespacePrefix: 1 }),
  queryResult: keys<QueryResult>()({ view: 1, total: 1, offset: 1, rows: 1, series: 1, timeKind: 1, lostEvents: 1, partial: 1, summary: 1 }),
  cpuSummary: keys<CpuSummary>()({ samples: 1, totalMs: 1, totalSamples: 1, runningSamples: 1, waitingSamples: 1, nativeSamples: 1, idleSamplesHidden: 1, truncatedStacks: 1, medianIntervalMs: 1, durationMs: 1, gaps: 1, capped: 1 }),
  method: keys<Method>()({ methodId: 1, name: 1, typeName: 1, namespace: 1, module: 1, token: 1, isUserCode: 1, file: 1, line: 1, rawName: 1, isGenerated: 1, sourceHint: 1 }),
  hotSpotRow: keys<HotSpotRow>()({ id: 1, methodId: 1, method: 1, inclusiveSamples: 1, exclusiveSamples: 1, inclusiveMs: 1, exclusiveMs: 1, timeKind: 1, waitSamples: 1, nativeSamples: 1, percentOfTotal: 1, percentSelf: 1 }),
  callTreeRow: keys<CallTreeRow>()({ id: 1, parentId: 1, methodId: 1, method: 1, inclusiveSamples: 1, exclusiveSamples: 1, inclusiveMs: 1, exclusiveMs: 1, timeKind: 1, waitSamples: 1, nativeSamples: 1, percentOfTotal: 1, percentSelf: 1, childCount: 1, recursive: 1 }),
  flameRow: keys<FlameRow>()({ id: 1, depth: 1, startFraction: 1, widthFraction: 1, methodId: 1, name: 1, samples: 1, ms: 1, merged: 1 }),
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
  E_TARGET_EXITED: 'Your app closed during the recording. The data recorded before that is kept.',
  E_NOT_DOTNET: 'Only .NET apps can be profiled.',
  E_ACCESS_DENIED: 'The app runs as another user or as administrator. Run it the same way as Kekenik Code.',
  E_ARCH_MISMATCH: 'The app and the profiler use different CPU types (x86, x64, Arm64). Build the app for the same type.',
  E_UNSUPPORTED_RUNTIME: 'Only .NET 6 or newer can be profiled. .NET Framework is not supported.',
  E_LOW_MEMORY: 'Your PC is low on memory. Close other programs and try again.',
  E_LOW_DISK: 'Your disk is almost full. Delete old profiler sessions or free some space.',
  E_LIMIT_REACHED: 'A safety limit stopped the recording. The data recorded up to that point is kept.',
  E_SESSION_NOT_FOUND: 'This session was deleted. Pick another one or record again.',
  E_SESSION_CORRUPT: 'This session file is damaged. Record again.',
  E_PARTIAL: 'Only part of the data could be read, so some numbers are incomplete.',
};

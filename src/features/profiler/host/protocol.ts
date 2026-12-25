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

/** Request types this client can send today, with their parameter and result shapes. */
export interface Requests {
  hello: { params: HelloParams; result: HelloResult };
  'env.check': { params: EnvCheckParams; result: EnvCheckResult };
  listProcesses: { params: undefined; result: ListProcessesResult };
  'host.log': { params: HostLogParams; result: HostLogResult };
  cancel: { params: CancelParams; result: CancelResult };
  shutdown: { params: undefined; result: EmptyResult };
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
  E_UNSUPPORTED_RUNTIME: 'Only .NET 10 or newer can be profiled. .NET Framework is not supported.',
  E_LOW_MEMORY: 'Your PC is low on memory. Close other programs and try again.',
  E_LOW_DISK: 'Your disk is almost full. Delete old profiler sessions or free some space.',
  E_LIMIT_REACHED: 'A safety limit stopped the recording. The data recorded up to that point is kept.',
  E_SESSION_NOT_FOUND: 'This session was deleted. Pick another one or record again.',
  E_SESSION_CORRUPT: 'This session file is damaged. Record again.',
  E_PARTIAL: 'Only part of the data could be read, so some numbers are incomplete.',
};

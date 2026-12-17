import { create } from 'zustand';
import { getSetting } from '@/features/settings/api';

export type DebugStatus = 'idle' | 'building' | 'starting' | 'running' | 'paused' | 'terminating';
export interface Thread { id: number; name: string }
export interface Frame { id: number; name: string; source?: { path?: string; name?: string }; line: number; column: number; moduleId?: string | number }
export interface Scope { name: string; variablesReference: number; expensive?: boolean }
export interface Variable { name: string; value: string; type?: string; evaluateName?: string; variablesReference: number; memoryReference?: string }
/** Result of a DAP `evaluate`; `variablesReference > 0` results expand through the shared lazy variables cache. */
export interface EvalResult { result: string; type?: string; variablesReference: number; memoryReference?: string }
export interface ExceptionDetails { exceptionId: string; description?: string; breakMode?: string; typeName?: string; message?: string; stackTrace?: string; inner?: string }
export type ReplKind = 'input' | 'result' | 'error' | 'adapter' | 'info';
export interface ReplEntry { id: number; kind: ReplKind; text: string; result?: EvalResult; epoch: number }
export type Caps = Record<string, unknown>;

interface State {
  status: DebugStatus; threads: Thread[]; threadId?: number; frames: Frame[]; totalFrames?: number; frameId?: number; scopes: Scope[];
  variables: Record<number, Variable[]>; capabilities: Caps; output: string; trace: string; exitCode?: number; adapterVersion?: string;
  attached: boolean; stopReason?: string; stopDescription?: string; exception?: ExceptionDetails;
  /** Incremented on every stop / frame switch / format change: everything evaluated under an older epoch is stale. */
  epoch: number;
  repl: ReplEntry[];
  /** Capabilities seen in the last session (persisted) — used to decide which breakpoint fields to show while idle. */
  knownCapabilities: Caps;
}
/**
 * Capabilities netcoredbg (Samsung/netcoredbg master, src/protocols/vscodeprotocol.cpp AddCapabilitiesTo, read 2026-12) reports.
 * Used only until a real session has reported its own; notably NO hit-count, log point, hover or value-formatting support.
 */
export const NETCOREDBG_CAPS: Caps = {
  supportsConfigurationDoneRequest: true, supportsFunctionBreakpoints: true, supportsConditionalBreakpoints: true, supportsSetVariable: true, supportsSetExpression: true,
  supportsTerminateRequest: true, supportsCancelRequest: true, supportsExceptionInfoRequest: true, supportsExceptionFilterOptions: true,
  exceptionBreakpointFilters: [{ filter: 'all', label: 'all' }, { filter: 'user-unhandled', label: 'user-unhandled' }],
};
export const useDebug = create<State>(() => ({ status: 'idle', threads: [], frames: [], scopes: [], variables: {}, capabilities: {}, output: '', trace: '', attached: false, epoch: 0, repl: [], knownCapabilities: NETCOREDBG_CAPS }));

export type Support = 'yes' | 'no' | 'unknown';
/** `unknown` until some adapter has reported capabilities; never claims support that was not reported. */
export function support(caps: Caps, key: string): Support { return Object.keys(caps).length === 0 ? 'unknown' : caps[key] === true ? 'yes' : 'no'; }
export function currentCaps(): Caps { const s = useDebug.getState(); return Object.keys(s.capabilities).length ? s.capabilities : s.knownCapabilities; }
export function useCurrentCaps(): Caps {
  const live = useDebug((s) => s.capabilities); const known = useDebug((s) => s.knownCapabilities);
  return Object.keys(live).length ? live : known;
}

export function appendOutput(text: string): void {
  const cap = Math.max(20000, getSetting<number>('debug.consoleBufferLines') * 160);
  useDebug.setState((s) => ({ output: (s.output + text).slice(-cap) }));
}
export function appendTrace(text: string): void {
  // Bounded ring: the most recent ~400 KB of DAP traffic.
  useDebug.setState((s) => ({ trace: (s.trace + text + '\n').slice(-400000) }));
}
let replId = 1;
export function pushRepl(kind: ReplKind, text: string, result?: EvalResult): number {
  const id = replId++;
  useDebug.setState((s) => ({ repl: [...s.repl, { id, kind, text, epoch: s.epoch, ...(result ? { result } : {}) }].slice(-500) }));
  return id;
}
export const clearRepl = (): void => useDebug.setState({ repl: [] });

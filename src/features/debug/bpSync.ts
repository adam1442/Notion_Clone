import { getSetting } from '@/features/settings/api';
import type { DapClient } from './dapClient';
import { useBreakpoints, type Breakpoint } from './breakpoints';
import { debugPathKey } from './paths';
import type { Caps } from './state';

/** A temporary breakpoint for Run to Cursor. `force` = ignore every other breakpoint on the way. */
export interface TempTarget { path: string; line: number; force: boolean }
export interface SourcePlan { list: Breakpoint[]; specs: Record<string, unknown>[]; tempIndex: number }
export interface AdapterBreakpoint { id?: number; line?: number; verified: boolean; message?: string }
export interface ExceptionFilterInfo { filter: string; label: string; description?: string; supportsCondition?: boolean; default?: boolean }

const same = (a: string, b: string): boolean => debugPathKey(a) === debugPathKey(b);
/** Fields are only sent when the adapter reported the matching capability. */
export function lineSpec(caps: Caps, b: Breakpoint): Record<string, unknown> {
  return {
    line: b.line,
    ...(b.condition && caps.supportsConditionalBreakpoints === true ? { condition: b.condition } : {}),
    ...(b.hitCondition && caps.supportsHitConditionalBreakpoints === true ? { hitCondition: b.hitCondition } : {}),
    ...(b.logMessage && caps.supportsLogPoints === true ? { logMessage: b.logMessage } : {}),
  };
}
/**
 * Breakpoints for one source file. A log point on an adapter without log point support is NOT sent (it would
 * silently turn into a stopping breakpoint), muted sets are empty without touching the store.
 */
export function planSource(caps: Caps, path: string, temp?: TempTarget): SourcePlan {
  const st = useBreakpoints.getState();
  const hidden = st.muted || temp?.force === true;
  const list = hidden ? [] : st.items.filter((b) => b.enabled && same(b.path, path) && !(b.logMessage && caps.supportsLogPoints !== true));
  const specs = list.map((b) => lineSpec(caps, b));
  let tempIndex = -1;
  if (temp && same(temp.path, path)) {
    tempIndex = list.findIndex((b) => b.line === temp.line && !b.condition && !b.hitCondition);
    if (tempIndex < 0) { specs.push({ line: temp.line }); tempIndex = specs.length - 1; }
  }
  return { list, specs, tempIndex };
}
export function sourcePaths(temp?: TempTarget): string[] {
  const all = [...useBreakpoints.getState().items.map((b) => b.path), ...(temp ? [temp.path] : [])];
  const seen = new Map<string, string>();
  for (const p of all) if (!seen.has(debugPathKey(p))) seen.set(debugPathKey(p), p);
  return [...seen.values()];
}
/** Copies the adapter's answer onto the store, unless the breakpoint changed while the request was in flight. */
export function applyResults(plan: SourcePlan, answers: AdapterBreakpoint[]): void {
  const store = useBreakpoints.getState();
  plan.list.forEach((sent, i) => {
    const a = answers[i]; const current = useBreakpoints.getState().items.find((b) => b.id === sent.id);
    if (a && current && current.line === sent.line && current.enabled) store.update(sent.id, { adapterId: a.id, verified: a.verified, message: a.message, ...(a.line && a.line > 0 && a.line !== sent.line ? { line: a.line, requestedLine: current.requestedLine ?? sent.line } : {}) });
  });
}

export async function applyFunctions(c: DapClient): Promise<void> {
  if (c.capabilities.supportsFunctionBreakpoints !== true) return;
  const st = useBreakpoints.getState();
  const list = st.muted ? [] : st.functions.filter((f) => f.enabled);
  const body = await c.request<{ breakpoints?: AdapterBreakpoint[] }>('setFunctionBreakpoints', { breakpoints: list.map((f) => ({ name: f.name, ...(f.condition && c.capabilities.supportsConditionalBreakpoints === true ? { condition: f.condition } : {}), ...(f.hitCondition && c.capabilities.supportsHitConditionalBreakpoints === true ? { hitCondition: f.hitCondition } : {}) })) });
  list.forEach((f, i) => { const a = body.breakpoints?.[i]; if (a) useBreakpoints.getState().updateFunction(f.id, { verified: a.verified, message: a.message }); });
}

const FRIENDLY: Record<string, { label: string; description: string }> = { all: { label: 'All Exceptions', description: 'Break when any exception is thrown' }, 'user-unhandled': { label: 'User-Unhandled Exceptions', description: 'Break on exceptions not handled by user code' } };
export const exceptionFilters = (caps: Caps): ExceptionFilterInfo[] => (Array.isArray(caps.exceptionBreakpointFilters) ? caps.exceptionBreakpointFilters as ExceptionFilterInfo[] : []).filter((f) => typeof f?.filter === 'string').map((f) => (!f.label || f.label === f.filter) && FRIENDLY[f.filter] ? { ...f, ...FRIENDLY[f.filter]! } : f);
/** Enabled filter ids: the user's choice once configured, else `debug.defaultExceptionFilters`. */
export function enabledFilters(caps: Caps): string[] {
  const ex = useBreakpoints.getState().exceptions; const all = exceptionFilters(caps).map((f) => f.filter);
  return ex.touched ? all.filter((f) => ex.enabled[f] === true) : all.filter((f) => getSetting<string[]>('debug.defaultExceptionFilters').includes(f));
}
export async function applyExceptions(c: DapClient): Promise<void> {
  const filters = exceptionFilters(c.capabilities); if (!filters.length) return;
  const on = enabledFilters(c.capabilities); const conditions = useBreakpoints.getState().exceptions.conditions;
  const withCondition = c.capabilities.supportsExceptionFilterOptions === true ? on.filter((f) => conditions[f]?.trim()) : [];
  await c.request('setExceptionBreakpoints', { filters: on.filter((f) => !withCondition.includes(f)), ...(withCondition.length ? { filterOptions: withCondition.map((f) => ({ filterId: f, condition: conditions[f]!.trim() })) } : {}) });
}

type BreakpointEventBody = { reason?: string; breakpoint?: AdapterBreakpoint & { source?: { path?: string } } };
/**
 * DAP `breakpoint` event. Matched by adapter id first, then by source path (normalised with `debugPathKey`, so `C:\\x` and
 * `c:/x` agree) + line (the line we sent or the one the adapter moved it to). Matching by id alone left breakpoints
 * unverified forever whenever the adapter omitted ids in `setBreakpoints` answers or reported another path spelling.
 */
export function applyBreakpointEvent(body: unknown): void {
  const b = (body as BreakpointEventBody | undefined)?.breakpoint; if (!b || (body as BreakpointEventBody).reason === 'removed') return;
  const st = useBreakpoints.getState(); const path = b.source?.path;
  let match = b.id !== undefined ? st.items.find((x) => x.adapterId === b.id) : undefined;
  if (!match && path && b.line) match = st.items.find((x) => same(x.path, path) && (x.line === b.line || x.requestedLine === b.line));
  if (!match) return;
  const moved = b.line && b.line > 0 && b.line !== match.line;
  st.update(match.id, { adapterId: b.id ?? match.adapterId, verified: !!b.verified, message: b.message, ...(moved ? { line: b.line!, requestedLine: match.requestedLine ?? match.line } : {}) });
}
/** `stopped` with hitBreakpointIds proves those breakpoints are bound. */
export function markHit(ids: number[] | undefined): void {
  if (!ids?.length) return; const st = useBreakpoints.getState();
  for (const b of st.items) if (b.adapterId !== undefined && ids.includes(b.adapterId) && !b.verified) st.update(b.id, { verified: true, message: undefined });
}

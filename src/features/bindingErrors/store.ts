import { create } from 'zustand';
import { throttle } from '@/core/async';
import { getSetting, setSetting } from '@/features/settings/api';
import { useLayout } from '@/state/layout.store';
import { notify } from '@/state/notifications.store';
import { LineRing } from '../dotnet/taskRunner';
import { BindingErrorParser, groupKey, type BindingError, type BindingKind } from './parser';

export type BindingSeverity = 'error' | 'warning';

export interface BindingGroup {
  key: string;
  kind: BindingKind;
  number: number;
  severity: BindingSeverity;
  path: string;
  dataItemType: string;
  targetElement: string;
  targetName: string;
  targetProperty: string;
  targetPropertyType: string;
  failedMember: string;
  onType: string;
  converter: string;
  message: string;
  inner: string;
  count: number;
  first: number;
  last: number;
  /** Occurrences per session id. */
  counts: Record<string, number>;
}

export interface BindingSession {
  id: string;
  title: string;
  source: 'run' | 'debug';
  startedAt: number;
  /** Non-ignored occurrences. */
  count: number;
}

interface State {
  /** Bumped (throttled) when groups changed; the groups themselves live outside the store. */
  version: number;
  sessions: BindingSession[];
  activeSessionId?: string;
  /** Occurrences in the active session (status bar badge). */
  liveCount: number;
  /** A binding line arrived through DAP `output` events (feature detection, see docs). */
  debugForwarded: boolean;
}

export const useBindingErrors = create<State>(() => ({ version: 0, sessions: [], liveCount: 0, debugForwarded: false }));

const MAX_GROUPS = 2000;
const MAX_SESSIONS = 20;
const groups = new Map<string, BindingGroup>();
const parsers = new Map<string, BindingErrorParser>();
const sessionMeta = new Map<string, BindingSession>();
const toasted = new Set<string>();
let raw = new LineRing(2000);
let flushTimer: ReturnType<typeof setTimeout> | undefined;

const ignoredSet = (): Set<string> => new Set(getSetting<string[]>('bindingErrors.ignored'));
export const isIgnored = (key: string): boolean => ignoredSet().has(key);

const publish = throttle(() => {
  const sessions = [...sessionMeta.values()].slice(-MAX_SESSIONS).map((s) => ({ ...s }));
  const active = useBindingErrors.getState().activeSessionId;
  useBindingErrors.setState((s) => ({ version: s.version + 1, sessions, liveCount: sessionMeta.get(active ?? '')?.count ?? 0 }));
}, 150);

export function getRawLines(): string[] {
  return raw.linesWithNotice();
}

export function listGroups(): BindingGroup[] {
  return [...groups.values()].sort((a, b) => b.last - a.last);
}

export function getGroup(key: string): BindingGroup | undefined {
  return groups.get(key);
}

export function beginSession(id: string, title: string, source: 'run' | 'debug'): void {
  if (sessionMeta.has(id)) return;
  if (getSetting<boolean>('bindingErrors.clearOnRun')) clearAll(false);
  sessionMeta.set(id, { id, title, source, startedAt: Date.now(), count: 0 });
  while (sessionMeta.size > MAX_SESSIONS) {
    const oldest = sessionMeta.keys().next().value as string;
    sessionMeta.delete(oldest);
    parsers.delete(oldest);
  }
  useBindingErrors.setState({ activeSessionId: id });
  publish();
}

export function clearAll(notifyUi = true): void {
  groups.clear();
  toasted.clear();
  raw = new LineRing(getSetting<number>('bindingErrors.bufferLines'));
  for (const s of sessionMeta.values()) s.count = 0;
  if (notifyUi) publish();
}

export function ignorePattern(key: string): void {
  const cur = getSetting<string[]>('bindingErrors.ignored');
  if (!cur.includes(key)) setSetting('bindingErrors.ignored', [...cur, key]);
  recount();
  publish();
}

export function unignorePattern(key: string): void {
  setSetting('bindingErrors.ignored', getSetting<string[]>('bindingErrors.ignored').filter((k) => k !== key));
  recount();
  publish();
}

function recount(): void {
  const ign = ignoredSet();
  for (const s of sessionMeta.values()) s.count = 0;
  for (const g of groups.values()) {
    if (ign.has(g.key)) continue;
    for (const [sid, n] of Object.entries(g.counts)) {
      const s = sessionMeta.get(sid);
      if (s) s.count += n;
    }
  }
}

function record(sessionId: string, e: BindingError): void {
  if (e.noise && !getSetting<boolean>('bindingErrors.includeVerbose')) return;
  raw.push(e.raw.replace(/\n/g, ' ⏎ '));
  const key = groupKey(e);
  const now = Date.now();
  let g = groups.get(key);
  if (!g) {
    if (groups.size >= MAX_GROUPS) {
      const oldest = listGroups().pop();
      if (oldest) groups.delete(oldest.key);
    }
    g = {
      key, kind: e.kind, number: e.number, severity: e.level === 'Warning' || e.level === 'Information' || e.level === 'Verbose' ? 'warning' : 'error',
      path: e.path ?? '', dataItemType: e.dataItemType ?? '', targetElement: e.targetElement ?? '', targetName: e.targetName ?? '', targetProperty: e.targetProperty ?? '',
      targetPropertyType: e.targetPropertyType ?? '', failedMember: e.failedMember ?? '', onType: e.onType ?? '', converter: e.converter ?? '', message: e.message, inner: e.inner ?? '',
      count: 0, first: now, last: now, counts: {},
    };
    groups.set(key, g);
  }
  g.count++;
  g.last = now;
  g.counts[sessionId] = (g.counts[sessionId] ?? 0) + 1;
  if (e.converter && !g.converter) g.converter = e.converter;
  const sess = sessionMeta.get(sessionId);
  if (sess && !isIgnored(key)) {
    sess.count++;
    if (!toasted.has(sessionId)) {
      toasted.add(sessionId);
      if (getSetting<boolean>('bindingErrors.autoOpen')) useLayout.getState().showToolWindow('bindingErrors');
      else if (getSetting<boolean>('bindingErrors.toastOnFirst')) {
        notify({ kind: 'warning', title: 'WPF binding error', message: `${e.message || 'Binding failed'}${e.path ? ` (Path=${e.path})` : ''}`, timeoutMs: 6000, actions: [{ label: 'Open Binding Errors', run: () => useLayout.getState().showToolWindow('bindingErrors') }] });
      }
    }
  }
  publish();
}

function scheduleFlush(sessionId: string): void {
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => flushSession(sessionId), 300);
}

export function flushSession(sessionId: string): void {
  const p = parsers.get(sessionId);
  const e = p?.flush();
  if (e) record(sessionId, e);
}

/** Feeds one output line. Returns true while the parser waits for continuation lines. */
export function ingest(sessionId: string, line: string): boolean {
  if (!getSetting<boolean>('bindingErrors.enabled')) return false;
  let p = parsers.get(sessionId);
  if (!p) {
    p = new BindingErrorParser();
    parsers.set(sessionId, p);
    if (raw.max !== getSetting<number>('bindingErrors.bufferLines') && raw.length === 0) raw = new LineRing(getSetting<number>('bindingErrors.bufferLines'));
  }
  for (const e of p.push(line)) record(sessionId, e);
  if (p.open) scheduleFlush(sessionId);
  return p.open;
}

export function markDebugForwarded(): void {
  if (!useBindingErrors.getState().debugForwarded) useBindingErrors.setState({ debugForwarded: true });
}

export const hasSession = (id: string): boolean => sessionMeta.has(id);

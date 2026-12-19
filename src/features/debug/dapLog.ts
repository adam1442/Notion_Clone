import { useSyncExternalStore } from 'react';
import { getSetting, onDidChange } from '@/features/settings/api';

/** out = client → adapter, in = adapter → client, err = local (stderr / client errors). */
export type DapDir = 'out' | 'in' | 'err';
export type DapKind = 'request' | 'reverse' | 'response' | 'event' | 'stderr' | 'error';
export interface DapEntry {
  n: number; t: number; session: number; dir: DapDir; kind: DapKind; seq?: number; name: string;
  success?: boolean; message?: string; latencyMs?: number; reqN?: number; size: number; preview: string; text: string; truncated: boolean;
}
export interface DapLogSession { id: number; startedAt: number; label: string }
interface Header { seq?: number; type?: string; command?: string; event?: string; request_seq?: number; success?: boolean; message?: string; body?: unknown; arguments?: unknown }

/** Bodies above this size are cut (the header fields are still parsed from the full text before cutting). */
export const DAP_MAX_BODY = 64 * 1024;
/** Hard memory ceiling for the whole ring, independent of the message-count limit. */
const CHAR_BUDGET = 12_000_000;
const MAX_SESSIONS = 30;

let buf: DapEntry[] = [];
let chars = 0; let counter = 0; let sessionSeq = 0; let currentSession = 0;
let sessions: DapLogSession[] = [];
let paused = false; let version = 0;
const pending = new Map<number, { n: number; t: number }>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

const enabled = (): boolean => getSetting<boolean>('debug.logDapTraffic') === true;
const limit = (): number => Math.max(100, Number(getSetting<number>('debug.dapLogLimit')) || 2000);
/** UI is notified at most every 150 ms, and only while a viewer is mounted (no polling, no work when hidden). */
function bump(): void {
  version++;
  if (timer || !listeners.size) return;
  timer = setTimeout(() => { timer = undefined; listeners.forEach((l) => l()); }, 150);
}
const subscribe = (l: () => void): (() => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useDapLogVersion = (): number => useSyncExternalStore(subscribe, () => version);

export const isDapError = (e: DapEntry): boolean => e.kind === 'error' || (e.kind === 'response' && e.success === false);
export const dapEntries = (): readonly DapEntry[] => buf;
export const dapSessions = (): readonly DapLogSession[] => sessions;
export const isDapPaused = (): boolean => paused;
export function setDapPaused(value: boolean): void { paused = value; bump(); }
export function clearDapLog(): void { buf = []; chars = 0; pending.clear(); sessions = sessions.filter((s) => s.id === currentSession); bump(); }
/** Ring positions are contiguous (only the head is trimmed), so a message number maps straight to an index. */
export function entryByN(n: number): DapEntry | undefined { const first = buf[0]; if (!first) return undefined; const e = buf[n - first.n]; return e && e.n === n ? e : undefined; }
export function findResponseFor(n: number): DapEntry | undefined {
  const first = buf[0]; if (!first) return undefined;
  for (let i = Math.max(0, n - first.n); i < buf.length; i++) if (buf[i]!.reqN === n) return buf[i];
  return undefined;
}

/** Every launch/attach starts a new capture group. No-op while capture is off. */
export function beginDapSession(label: string): void {
  if (!enabled()) { currentSession = 0; return; }
  currentSession = ++sessionSeq; pending.clear();
  sessions = [...sessions, { id: currentSession, startedAt: Date.now(), label }].slice(-MAX_SESSIONS);
  bump();
}
function push(e: Omit<DapEntry, 'n' | 't' | 'session'>): DapEntry {
  if (!currentSession) beginDapSession('Session (capture enabled while running)');
  const entry: DapEntry = { ...e, n: ++counter, t: Date.now(), session: currentSession };
  buf.push(entry); chars += entry.text.length + entry.preview.length;
  const max = limit();
  while (buf.length > 1 && (buf.length > max || chars > CHAR_BUDGET)) { const o = buf.shift()!; chars -= o.text.length + o.preview.length; }
  bump();
  return entry;
}
const compact = (v: unknown): string => { if (v === undefined) return ''; try { return (JSON.stringify(v) ?? '').slice(0, 200); } catch { return ''; } };

/** Called by the DAP client for every message in both directions. Does nothing unless `debug.logDapTraffic` is on. */
export function captureDap(direction: 'send' | 'receive' | 'error', text: string): void {
  if (!enabled() || paused) return;
  if (direction === 'error') { push({ dir: 'err', kind: 'error', name: 'client error', size: text.length, preview: text.slice(0, 200), text, truncated: false }); return; }
  const dir: DapDir = direction === 'send' ? 'out' : 'in';
  const size = text.length; const big = size > DAP_MAX_BODY;
  const body = big ? `${text.slice(0, DAP_MAX_BODY)}\n… truncated (${size} characters in total)` : text;
  let m: Header;
  try { m = JSON.parse(text) as Header; } catch { push({ dir, kind: 'error', name: 'invalid JSON', size, preview: text.slice(0, 200), text: body, truncated: big }); return; }
  const common = { dir, seq: m.seq, size, text: body, truncated: big };
  if (m.type === 'request') {
    const e = push({ ...common, kind: dir === 'out' ? 'request' : 'reverse', name: m.command ?? '?', preview: big ? '(large message)' : compact(m.arguments) });
    if (dir === 'out' && typeof m.seq === 'number') { pending.set(m.seq, { n: e.n, t: e.t }); if (pending.size > 500) pending.delete(pending.keys().next().value as number); }
  } else if (m.type === 'response') {
    const p = dir === 'in' && typeof m.request_seq === 'number' ? pending.get(m.request_seq) : undefined;
    if (p && typeof m.request_seq === 'number') pending.delete(m.request_seq);
    push({ ...common, kind: 'response', name: m.command ?? '?', success: m.success !== false, message: m.message, reqN: p?.n, latencyMs: p ? Date.now() - p.t : undefined, preview: big ? '(large message)' : m.success === false ? (m.message ?? compact(m.body)) : compact(m.body) });
  } else push({ ...common, kind: 'event', name: m.event ?? m.type ?? '?', preview: big ? '(large message)' : compact(m.body) });
}
/** Adapter stderr (the transport's log channel). */
export function captureStderr(line: string): void {
  if (!enabled() || paused) return;
  push({ dir: 'err', kind: 'stderr', name: 'stderr', size: line.length, preview: line.slice(0, 200), text: line.slice(0, DAP_MAX_BODY), truncated: line.length > DAP_MAX_BODY });
}
/** Turning the setting off stops capture and frees the buffer. */
export function wireDapLog(): void {
  onDidChange('debug.logDapTraffic', (v) => { if (v !== true) { buf = []; chars = 0; pending.clear(); sessions = []; currentSession = 0; paused = false; bump(); } });
}

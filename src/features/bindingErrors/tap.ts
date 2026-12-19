import { getSetting } from '@/features/settings/api';

/**
 * Lightweight tap for the Run console and the Debug console. Static part only: a substring test per line. The store/parser
 * module is imported on the first matching line, so nothing is loaded (and nothing is copied) for non-WPF output.
 */
type StoreMod = typeof import('./store');
let store: StoreMod | null = null;
let loading = false;
const queue: Array<() => void> = [];
const open = new Set<string>();
const titles = new Map<string, string>();
const MARK = 'System.Windows.Data';

function withStore(fn: (s: StoreMod) => void): void {
  if (store) return fn(store);
  if (queue.length < 500) queue.push(() => fn(store!));
  if (loading) return;
  loading = true;
  void import('./store').then((m) => {
    store = m;
    queue.splice(0).forEach((f) => f());
  });
}

function route(id: string, source: 'run' | 'debug', line: string): void {
  withStore((s) => {
    if (!s.hasSession(id)) s.beginSession(id, titles.get(id) ?? (source === 'debug' ? 'Debug session' : 'Run'), source);
    if (s.ingest(id, line)) open.add(id);
    else open.delete(id);
  });
}

/** Called for every Run console line. */
export function tapRunLine(id: string, line: string): void {
  if (!open.has(id) && line.indexOf(MARK) < 0) return;
  if (!open.has(id) && !getSetting<boolean>('bindingErrors.enabled')) return;
  route(id, 'run', line);
}

export function tapRunStart(id: string, title: string): void {
  titles.set(id, title);
  if (store) store.beginSession(id, title, 'run');
}

export function tapRunEnd(id: string): void {
  open.delete(id);
  store?.flushSession(id);
  titles.delete(id);
}

let debugGen = 0;
let carry = '';

export function tapDebugStart(): void {
  debugGen++;
  carry = '';
  const id = `debug:${debugGen}`;
  titles.set(id, 'Debug session');
  if (store) store.beginSession(id, 'Debug session', 'debug');
}

/** Called for DAP `output` events (any category except telemetry). */
export function tapDebugOutput(text: string): void {
  const id = `debug:${debugGen}`;
  if (!open.has(id) && text.indexOf(MARK) < 0 && !carry) return;
  const data = carry + text;
  const parts = data.split(/\r?\n/);
  carry = parts.pop() ?? '';
  if (carry.length > 8192) carry = '';
  for (const l of parts) {
    if (!open.has(id) && l.indexOf(MARK) < 0) continue;
    if (!getSetting<boolean>('bindingErrors.enabled')) return;
    if (l.indexOf(MARK) >= 0) withStore((s) => s.markDebugForwarded());
    route(id, 'debug', l);
  }
}

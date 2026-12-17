import { create } from 'zustand';
import { Emitter } from '@/core/events';
import { fromFileUri, normalizeKey } from '@/platform/path';
import type { Diagnostic, SeverityLevel } from '../types';

export interface FileDiagnostics {
  uri: string;
  path: string;
  items: Diagnostic[];
  version?: number;
}
export interface DiagnosticCounts {
  error: number;
  warning: number;
  information: number;
  hint: number;
}
interface DiagState {
  /** Keyed by `normalizeKey(path)`. */
  files: Record<string, FileDiagnostics>;
  counts: DiagnosticCounts;
  version: number;
}

const zero = (): DiagnosticCounts => ({ error: 0, warning: 0, information: 0, hint: 0 });
const slot = (sev: number | undefined): keyof DiagnosticCounts => (sev === 2 ? 'warning' : sev === 3 ? 'information' : sev === 4 ? 'hint' : 'error');

/** Reactive state for React (`useDiagnostics(s => s.counts)`). Mutate only through the functions below. */
export const useDiagnostics = create<DiagState>(() => ({ files: {}, counts: zero(), version: 0 }));

const changed = new Emitter<{ key: string; uri: string } | null>();

export function pathOfUri(uri: string): string {
  try {
    return fromFileUri(uri);
  } catch {
    return uri;
  }
}
const keyOfUri = (uri: string): string => normalizeKey(pathOfUri(uri));

function tally(items: Diagnostic[], counts: DiagnosticCounts, sign: 1 | -1): void {
  for (const d of items) counts[slot(d.severity)] += sign;
}

/** Post-processing of server diagnostics (e.g. the XAML code-behind layer downgrades names that only exist after the markup compile). */
export type DiagnosticTransform = (path: string, items: Diagnostic[]) => Diagnostic[];
const transforms = new Set<DiagnosticTransform>();
const rawStore = new Map<string, { uri: string; items: Diagnostic[]; version?: number }>();

export function registerDiagnosticTransform(fn: DiagnosticTransform): () => void {
  transforms.add(fn);
  return () => void transforms.delete(fn);
}

function transformed(uri: string, items: Diagnostic[]): Diagnostic[] {
  if (transforms.size === 0 || items.length === 0) return items;
  const path = pathOfUri(uri);
  let out = items;
  for (const t of transforms) {
    try {
      out = t(path, out);
    } catch {
      /* a faulty transform must never hide the server's diagnostics */
    }
  }
  return out;
}

function commit(uri: string, key: string, items: Diagnostic[], version?: number): void {
  const s = useDiagnostics.getState();
  const prev = s.files[key];
  if (!prev && items.length === 0) return;
  const counts = { ...s.counts };
  if (prev) tally(prev.items, counts, -1);
  tally(items, counts, 1);
  const files = { ...s.files };
  if (items.length === 0) delete files[key];
  else files[key] = { uri, path: pathOfUri(uri), items, version };
  useDiagnostics.setState({ files, counts, version: s.version + 1 });
  changed.fire({ key, uri });
}

export function setDiagnostics(uri: string, items: Diagnostic[], version?: number): void {
  const key = keyOfUri(uri);
  if (items.length === 0) rawStore.delete(key);
  else rawStore.set(key, { uri, items, version });
  commit(uri, key, transformed(uri, items), version);
}

/** What the server actually sent (before transforms). */
export const getRawDiagnostics = (uriOrPath: string): Diagnostic[] => rawStore.get(uriOrPath.startsWith('file:') ? keyOfUri(uriOrPath) : normalizeKey(uriOrPath))?.items ?? [];

/** Re-runs the transforms over the raw diagnostics of one file (or of every file) — call after a transform's inputs changed. */
export function reapplyDiagnostics(pathOrUri?: string): void {
  const key = pathOrUri ? (pathOrUri.startsWith('file:') ? keyOfUri(pathOrUri) : normalizeKey(pathOrUri)) : null;
  for (const [k, r] of rawStore) if (key === null || k === key) commit(r.uri, k, transformed(r.uri, r.items), r.version);
}

export function clearDiagnostics(): void {
  rawStore.clear();
  useDiagnostics.setState((s) => ({ files: {}, counts: zero(), version: s.version + 1 }));
  changed.fire(null);
}

export const getDiagnostics = (uriOrPath: string): Diagnostic[] => {
  const key = uriOrPath.startsWith('file:') ? keyOfUri(uriOrPath) : normalizeKey(uriOrPath);
  return useDiagnostics.getState().files[key]?.items ?? [];
};

/** `uri` = a file URI / path, or `'*'` for any change. Returns an unsubscribe function. */
export function subscribeDiagnostics(target: string | '*', cb: (uri: string | null) => void): () => void {
  const key = target === '*' ? null : target.startsWith('file:') ? keyOfUri(target) : normalizeKey(target);
  return changed.event((e) => {
    if (key === null || e === null || e.key === key) cb(e?.uri ?? null);
  });
}

let cacheVersion = -1;
const cache = new Map<string, SeverityLevel>();
const worst = (items: Diagnostic[]): SeverityLevel => items.reduce<number>((m, d) => Math.min(m, d.severity ?? 1), 5) as SeverityLevel;

/** 1 error … 4 hint, 0 when the file/directory has no diagnostics. Directories are aggregated lazily and cached per store version. */
export function worstSeverityForPath(path: string): SeverityLevel {
  const s = useDiagnostics.getState();
  if (cacheVersion !== s.version) {
    cache.clear();
    cacheVersion = s.version;
  }
  const key = normalizeKey(path);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let result: SeverityLevel = 0;
  const own = s.files[key];
  if (own) result = worst(own.items);
  else {
    const prefix = key.endsWith('/') ? key : `${key}/`;
    let w = 5;
    for (const k in s.files) {
      if (k.startsWith(prefix)) w = Math.min(w, worst(s.files[k].items));
      if (w === 1) break;
    }
    result = (w === 5 ? 0 : w) as SeverityLevel;
  }
  cache.set(key, result);
  return result;
}

export const DiagnosticsStore = { use: useDiagnostics, set: setDiagnostics, clear: clearDiagnostics, get: getDiagnostics, subscribe: subscribeDiagnostics, worstSeverityForPath };

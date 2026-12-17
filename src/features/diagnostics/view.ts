import { create } from 'zustand';
import { getDoc } from '@/features/editor/service/documents';
import type { Diagnostic, SeverityLevel } from '@/features/lsp/types';
import { useDiagnostics, type FileDiagnostics } from '@/features/lsp/stores/diagnosticsStore';
import { normalizeKey } from '@/platform/path';
import { getDiagConfig, stageCfgOf } from './config';
import { getFileLevel } from './highlightLevel';
import { decide } from './stages';
import { MSEV, MSEV_OF_LSP } from './types';

/**
 * “View” of the raw DiagnosticsStore for consumers that are not Monaco (Explorer decorations, Problems window).
 * Same decision stages as the marker pipeline, never mutates the store. `useDiagView.version` bumps whenever a
 * pipeline-relevant setting or a per-file highlighting level changes.
 */
export const useDiagView = create<{ version: number }>(() => ({ version: 0 }));
export const bumpDiagView = (): void => useDiagView.setState((s) => ({ version: s.version + 1 }));

const LSP_OF_MSEV: Record<number, SeverityLevel> = { 8: 1, 4: 2, 2: 3, 1: 4 };

/** Items of one file that survive the editor filters (original objects, severities remapped when overridden). */
export function filterForView(path: string, items: readonly Diagnostic[]): Diagnostic[] {
  const cfg = getDiagConfig();
  const stageCfg = stageCfgOf(cfg);
  const doc = getDoc(path);
  const level = getFileLevel(doc ? doc.model.uri.toString() : `\u0000${normalizeKey(path)}`, cfg.defaultLevel);
  const out: Diagnostic[] = [];
  for (const d of items) {
    const sev = MSEV_OF_LSP[d.severity ?? 1] ?? MSEV.error;
    const src = d.source === 'xaml' ? 'xaml' : 'lsp';
    const dec = decide({ sev, code: d.code === undefined ? '' : String(d.code), tags: (d.tags ?? []) as readonly number[], src }, stageCfg, level, false);
    if (!dec) continue;
    out.push(dec.sev === sev ? d : { ...d, severity: LSP_OF_MSEV[dec.sev] as Diagnostic['severity'] });
  }
  return out;
}

/** Problems window input: raw files unless “follow editor filters” is on; hints can be hidden independently. */
export function problemsFiles(files: readonly FileDiagnostics[]): FileDiagnostics[] {
  const { problems } = getDiagConfig();
  if (!problems.followEditor && problems.showHints) return files as FileDiagnostics[];
  const out: FileDiagnostics[] = [];
  for (const f of files) {
    let items = problems.followEditor ? filterForView(f.path, f.items) : f.items;
    if (!problems.showHints) items = items.filter((d) => d.severity !== 4);
    if (items.length) out.push(items === f.items ? f : { ...f, items });
  }
  return out;
}

let cacheKey = '';
const cache = new Map<string, SeverityLevel>();

/** Like `worstSeverityForPath` but respecting the editor filters (files and directories). 0 = nothing to show. */
export function worstFilteredSeverityForPath(path: string): SeverityLevel {
  const s = useDiagnostics.getState();
  const ck = `${s.version}:${useDiagView.getState().version}`;
  if (ck !== cacheKey) {
    cache.clear();
    cacheKey = ck;
  }
  const key = normalizeKey(path);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const worst = (f: FileDiagnostics): number => filterForView(f.path, f.items).reduce<number>((m, d) => Math.min(m, d.severity ?? 1), 5);
  let w = 5;
  const own = s.files[key];
  if (own) w = worst(own);
  else {
    const prefix = key.endsWith('/') ? key : `${key}/`;
    for (const k in s.files) {
      if (k.startsWith(prefix)) w = Math.min(w, worst(s.files[k]));
      if (w === 1) break;
    }
  }
  const result = (w === 5 ? 0 : w) as SeverityLevel;
  cache.set(key, result);
  return result;
}

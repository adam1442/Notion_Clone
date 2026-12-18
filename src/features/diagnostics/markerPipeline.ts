import type * as M from 'monaco-editor';
import { getMonaco } from '@/features/editor/monaco/loader';
import { getDiagConfig, stageCfgOf } from './config';
import { getFileLevel } from './highlightLevel';
import { decide, sourceOfOwner } from './stages';
import { sanitizeTags } from './types';

/**
 * THE single place that writes Monaco markers (`setModelMarkers`). Producers (LSP / XAML / build / git …) hand their
 * untouched markers to `publish(owner, model, markers)`; the pipeline keeps them as the raw per-model copy and projects
 * them through source toggle → code override → group rules → severity visibility → highlighting level → de-dup/cap
 * (stages in `stages.ts`). Re-projection is debounced (100 ms), incremental (only affected models) and only done for
 * models that are shown in an editor — others are marked stale and projected when an editor attaches.
 */
interface Raw { marker: M.editor.IMarkerData; origin?: unknown }
interface Entry { model: M.editor.ITextModel; owners: Map<string, Raw[]>; applied: Set<string> }

const PREVIEW_OWNER = 'preview';
const DEBOUNCE_MS = 100;
const entries = new Map<string, Entry>();
const attached = new Map<string, number>();
const stale = new Set<string>();
const pending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let monacoRef: typeof M | null = null;
let installed = false;
let firstUse: (() => void) | null = null;

const codeOf = (m: M.editor.IMarkerData): string => (typeof m.code === 'string' ? m.code : m.code?.value ?? '');

function schedule(uri: string): void {
  pending.add(uri);
  timer ??= setTimeout(flush, DEBOUNCE_MS);
}

function flush(): void {
  timer = null;
  const list = [...pending];
  pending.clear();
  for (const uri of list) {
    // Shown models are projected now; models that already carry our markers keep being updated so nothing stale lingers.
    if ((attached.get(uri) ?? 0) > 0 || (entries.get(uri)?.applied.size ?? 0) > 0) {
      stale.delete(uri);
      apply(uri);
    } else stale.add(uri);
  }
}

function apply(uri: string): void {
  const e = entries.get(uri);
  const monaco = monacoRef ?? getMonaco();
  if (!e || !monaco || e.model.isDisposed()) return;
  monacoRef = monaco;
  const cfg = getDiagConfig();
  const stageCfg = stageCfgOf(cfg);
  const level = getFileLevel(uri, cfg.defaultLevel);
  // “build” last so a language-server duplicate wins the de-dup.
  const owners = [...new Set([...e.owners.keys(), ...e.applied])].sort((a, b) => Number(a === 'build') - Number(b === 'build'));
  const seen = new Set<string>();
  const out = new Map<string, M.editor.IMarkerData[]>();
  let total = 0;
  for (const owner of owners) {
    const list: M.editor.IMarkerData[] = [];
    out.set(owner, list);
    const exempt = owner === PREVIEW_OWNER;
    for (const raw of e.owners.get(owner) ?? []) {
      const m = raw.marker;
      // Only the two tags Monaco knows (1 Unnecessary, 2 Deprecated); foreign tag numbers must never reach the strike-through class.
      const tags = sanitizeTags(m.tags as readonly number[] | undefined);
      const dec = decide({ sev: m.severity as number, code: codeOf(m), tags, src: sourceOfOwner(owner) }, stageCfg, level, exempt);
      if (!dec) continue;
      if (!exempt) {
        const key = `${m.startLineNumber}:${m.startColumn}:${m.endLineNumber}:${m.endColumn}:${dec.sev}:${codeOf(m)}:${m.message}`;
        if (seen.has(key)) continue;
        seen.add(key);
      }
      list.push(dec.sev === m.severity && dec.tags.length === (m.tags?.length ?? 0) ? m : { ...m, severity: dec.sev as M.MarkerSeverity, tags: [...dec.tags] as M.MarkerTag[] });
      if (!exempt) total++;
    }
  }
  if (total > cfg.maxPerFile) {
    // Cap: keep the most severe markers (stable inside a severity), across all owners.
    const all = [...out.entries()].filter(([o]) => o !== PREVIEW_OWNER).flatMap(([o, l]) => l.map((m) => ({ o, m })));
    all.sort((a, b) => (b.m.severity as number) - (a.m.severity as number));
    const keep = new Set(all.slice(0, cfg.maxPerFile).map((x) => x.m));
    for (const [o, l] of out) if (o !== PREVIEW_OWNER) out.set(o, l.filter((m) => keep.has(m)));
  }
  e.applied = new Set();
  for (const [owner, list] of out) {
    monaco.editor.setModelMarkers(e.model, owner, list);
    if (list.length) e.applied.add(owner);
  }
}

function track(ed: M.editor.ICodeEditor): void {
  let cur: string | null = null;
  const set = (m: M.editor.ITextModel | null): void => {
    const next = m ? m.uri.toString() : null;
    if (next === cur) return;
    if (cur) {
      const n = (attached.get(cur) ?? 1) - 1;
      if (n <= 0) attached.delete(cur);
      else attached.set(cur, n);
    }
    cur = next;
    if (next) {
      attached.set(next, (attached.get(next) ?? 0) + 1);
      if (stale.has(next)) schedule(next);
    }
  };
  set(ed.getModel());
  ed.onDidChangeModel(() => set(ed.getModel()));
  ed.onDidDispose(() => set(null));
}

export const markerPipeline = {
  /** Runs once, on the first publish — used to wire the appearance engine even when no document-open event was seen. */
  onFirstUse(fn: () => void): void {
    firstUse = fn;
  },

  /** Called once Monaco is loaded (idempotent). */
  install(monaco: typeof M): void {
    monacoRef = monaco;
    if (installed) return;
    installed = true;
    monaco.editor.getEditors().forEach(track);
    monaco.editor.onDidCreateEditor(track);
  },

  /** Replaces all markers of `owner` for `model`. `origins[i]` is the producer's original diagnostic (kept for quick-fixes). */
  publish(owner: string, model: M.editor.ITextModel, markers: readonly M.editor.IMarkerData[], origins?: readonly unknown[]): void {
    if (model.isDisposed()) return;
    if (firstUse) {
      const f = firstUse;
      firstUse = null;
      f();
    }
    const uri = model.uri.toString();
    let e = entries.get(uri);
    if (!e) {
      if (markers.length === 0) return;
      e = { model, owners: new Map(), applied: new Set() };
      entries.set(uri, e);
      model.onWillDispose(() => {
        entries.delete(uri);
        attached.delete(uri);
        stale.delete(uri);
        pending.delete(uri);
      });
    }
    if (markers.length === 0) e.owners.delete(owner);
    else e.owners.set(owner, markers.map((marker, i) => ({ marker, origin: origins?.[i] })));
    schedule(uri);
  },

  clearOwner(owner: string, model: M.editor.ITextModel): void {
    this.publish(owner, model, []);
  },

  /** Re-projects every known model (settings changed). Detached models are projected lazily on attach. */
  rerunAll(): void {
    for (const uri of entries.keys()) schedule(uri);
  },

  rerunModel(uri: string): void {
    if (entries.has(uri)) schedule(uri);
  },

  /** The producer's original diagnostic behind a displayed marker (matched by start position + code). */
  originOf(uri: string, m: { startLineNumber: number; startColumn: number; code?: string | { value: string } }): unknown {
    const e = entries.get(uri);
    if (!e) return undefined;
    const code = typeof m.code === 'string' ? m.code : m.code?.value ?? '';
    for (const list of e.owners.values()) {
      const hit = list.find((r) => r.marker.startLineNumber === m.startLineNumber && r.marker.startColumn === m.startColumn && codeOf(r.marker) === code);
      if (hit) return hit.origin;
    }
    return undefined;
  },

  /** Raw (unfiltered) marker count — diagnostics for the status widget tooltip. */
  rawCount(uri: string): number {
    let n = 0;
    for (const l of entries.get(uri)?.owners.values() ?? []) n += l.length;
    return n;
  },
};

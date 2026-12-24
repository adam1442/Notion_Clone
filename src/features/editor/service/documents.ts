import type { editor, IDisposable } from 'monaco-editor';
import { create } from 'zustand';
import { platformReady } from '@/app/services';
import { createLogger } from '@/core/log';
import { Emitter } from '@/core/events';
import { normalizeKey, toFileUri } from '@/platform/path';
import { isVirtualReadOnly } from '@/features/decompile/virtualDocs';
import { getEditorSettings, type EditorSettings, type LargeMode } from '../editorSettings';
import { decodeBytes, type EncodingId } from '../io/encoding';
import { EditorConfigResolver, type EditorConfigProps } from '../io/editorconfig';
import { isKnownLanguage, languageIdForPath, onDidChangeLanguages, SNIFF_BYTES } from '../languages/languageRegistry';
import { getMonaco, loadMonaco } from '../monaco/loader';
import { persianAwareness } from '../monaco/persianAwareness';
import { allOpenPaths, isPathOpen, useGroups } from './groupsStore';

const log = createLogger('editor.docs');
const MB = 1024 * 1024;
const GRACE_MS = 10_000;
const VIEW_STATE_LIMIT = 100;

export type Eol = 'LF' | 'CRLF';
export type ExternalState = 'none' | 'changed' | 'deleted';

/** Reactive, serialisable facts about an open document (status bar, tabs, banners). */
export interface DocState {
  path: string;
  languageId: string;
  encoding: EncodingId;
  bom: boolean;
  eol: Eol;
  dirty: boolean;
  readOnly: boolean;
  large: LargeMode;
  persian: boolean;
  external: ExternalState;
  insertSpaces: boolean;
  tabSize: number;
  sizeBytes: number;
}

export const useDocs = create<{ docs: Record<string, DocState> }>(() => ({ docs: {} }));

/** Non-reactive companion of `DocState` (owns the Monaco model). */
export interface Doc {
  key: string;
  path: string;
  model: editor.ITextModel;
  savedVersion: number;
  props: EditorConfigProps;
  mtimeMs: number;
  lastUsed: number;
  graceTimer?: ReturnType<typeof setTimeout>;
  disposables: IDisposable[];
}

export const docKey = (path: string): string => normalizeKey(path);

const live = new Map<string, Doc>();
const inflight = new Map<string, Promise<Doc>>();
const viewStates = new Map<string, editor.ICodeEditorViewState>();
let resolver: EditorConfigResolver | null = null;

export const docEvents = {
  opened: new Emitter<Doc>(),
  disposed: new Emitter<string>(),
  contentChanged: new Emitter<Doc>(),
  dirtyChanged: new Emitter<Doc>(),
};

/** Documents whose language the user picked by hand in the status bar: detection must not override that. */
const manualLanguage = new Set<string>();

export function markManualLanguage(path: string): void {
  manualLanguage.add(docKey(path));
}

/**
 * A plugin language appeared/disappeared (or `files.associations` changed): re-detect the language of every open
 * file and drop plugin diagnostics that belonged to the old language. Monaco cannot unregister a language id, so
 * going back to plain text is simply `setModelLanguage`.
 */
export function redetectOpenLanguages(): void {
  const monaco = getMonaco();
  if (!monaco) return;
  for (const doc of live.values()) {
    const current = doc.model.getLanguageId();
    if (manualLanguage.has(doc.key)) {
      if (isKnownLanguage(current)) continue;
      manualLanguage.delete(doc.key);
    }
    if (useDocs.getState().docs[doc.key]?.large === 'huge') continue;
    const end = doc.model.getPositionAt(SNIFF_BYTES);
    const head = doc.model.getValueInRange({ startLineNumber: 1, startColumn: 1, endLineNumber: end.lineNumber, endColumn: end.column });
    const next = languageIdForPath(doc.path, head);
    if (next === current) continue;
    monaco.editor.setModelLanguage(doc.model, next);
    for (const marker of monaco.editor.getModelMarkers({ resource: doc.model.uri })) {
      if (marker.owner.startsWith('plugin:')) monaco.editor.setModelMarkers(doc.model, marker.owner, []);
    }
  }
}

onDidChangeLanguages(redetectOpenLanguages);

export function patchDoc(key: string, patch: Partial<DocState>): void {
  useDocs.setState((s) => (s.docs[key] ? { docs: { ...s.docs, [key]: { ...s.docs[key], ...patch } } } : s));
}

export function getDoc(path: string): Doc | undefined {
  return live.get(docKey(path));
}
export function getDocState(path: string): DocState | undefined {
  return useDocs.getState().docs[docKey(path)];
}
export function listDocs(): Doc[] {
  return Array.from(live.values());
}

export async function getEditorConfig(): Promise<EditorConfigResolver> {
  if (!resolver) resolver = new EditorConfigResolver((await platformReady).fs);
  return resolver;
}
export function invalidateEditorConfig(path?: string): void {
  resolver?.invalidate(path);
}

export function classifySize(bytes: number, s: EditorSettings = getEditorSettings()): LargeMode {
  if (bytes > s.hugeFileMb * MB) return 'huge';
  if (bytes > s.largeFileMb * MB) return 'large';
  return 'normal';
}

// ---------- view states (LRU, in memory; cheap form for session restore) ----------
export function saveViewState(path: string, vs: editor.ICodeEditorViewState | null): void {
  if (!vs) return;
  const key = docKey(path);
  viewStates.delete(key);
  viewStates.set(key, vs);
  if (viewStates.size > VIEW_STATE_LIMIT) viewStates.delete(viewStates.keys().next().value as string);
}
export function takeViewState(path: string): editor.ICodeEditorViewState | undefined {
  return viewStates.get(docKey(path));
}
export interface CheapViewState {
  line: number;
  column: number;
  top: number;
}
export function cheapViewStates(paths: string[]): Record<string, CheapViewState> {
  const out: Record<string, CheapViewState> = {};
  for (const p of paths) {
    const vs = viewStates.get(docKey(p));
    const pos = vs?.cursorState?.[0]?.position as { lineNumber: number; column: number } | undefined;
    if (vs && pos) out[p] = { line: pos.lineNumber, column: pos.column, top: (vs.viewState as { scrollTop?: number }).scrollTop ?? 0 };
  }
  return out;
}

// ---------- model creation ----------
export async function openDoc(path: string): Promise<Doc> {
  const key = docKey(path);
  const existing = live.get(key);
  if (existing) {
    existing.lastUsed = Date.now();
    if (existing.graceTimer) clearTimeout(existing.graceTimer);
    existing.graceTimer = undefined;
    return existing;
  }
  let p = inflight.get(key);
  if (!p) {
    p = loadDoc(path).finally(() => inflight.delete(key));
    inflight.set(key, p);
  }
  return p;
}

async function loadDoc(path: string): Promise<Doc> {
  const [monaco, platform] = await Promise.all([loadMonaco(), platformReady]);
  const st = await platform.fs.stat(path);
  if (!st || st.kind !== 'file') throw new Error(`File not found: ${path}`);
  const bytes = await platform.fs.readBytes(path);
  const settings = getEditorSettings();
  const large = classifySize(bytes.length, settings);
  const decoded = decodeBytes(bytes);
  const props = await (await getEditorConfig()).resolve(path).catch(() => ({ raw: {} }) as EditorConfigProps);
  const uri = monaco.Uri.parse(toFileUri(path));
  monaco.editor.getModel(uri)?.dispose();
  const languageId = large === 'huge' ? 'plaintext' : languageIdForPath(path, decoded.text);
  const model = monaco.editor.createModel(decoded.text, languageId, uri);
  const key = docKey(path);
  const doc: Doc = { key, path, model, savedVersion: model.getAlternativeVersionId(), props, mtimeMs: st.mtimeMs, lastUsed: Date.now(), disposables: [] };
  doc.disposables.push(persianAwareness.attach(model, decoded.text));
  applyEditorConfig(doc, large);
  if (decoded.text.length === 0 && props.end_of_line) model.setEOL(props.end_of_line === 'crlf' ? monaco.editor.EndOfLineSequence.CRLF : monaco.editor.EndOfLineSequence.LF);
  const eol: Eol = model.getEOL() === '\r\n' ? 'CRLF' : 'LF';
  const options = model.getOptions();
  live.set(key, doc);
  useDocs.setState((s) => ({
    docs: {
      ...s.docs,
      [key]: {
        path, languageId, encoding: decoded.encoding, bom: decoded.bom, eol, dirty: false, readOnly: large === 'huge' || !!st.readonly || isVirtualReadOnly(path), large,
        persian: persianAwareness.has(model), external: 'none', insertSpaces: options.insertSpaces, tabSize: options.tabSize, sizeBytes: bytes.length,
      },
    },
  }));
  doc.disposables.push(
    model.onDidChangeContent(() => {
      const dirty = model.getAlternativeVersionId() !== doc.savedVersion;
      docEvents.contentChanged.fire(doc);
      if (useDocs.getState().docs[key]?.dirty !== dirty) {
        patchDoc(key, { dirty });
        docEvents.dirtyChanged.fire(doc);
      }
      const eolNow: Eol = model.getEOL() === '\r\n' ? 'CRLF' : 'LF';
      if (useDocs.getState().docs[key]?.eol !== eolNow) patchDoc(key, { eol: eolNow });
    }),
    model.onDidChangeOptions(() => {
      const o = model.getOptions();
      patchDoc(key, { insertSpaces: o.insertSpaces, tabSize: o.tabSize });
    }),
    model.onDidChangeLanguage((e) => patchDoc(key, { languageId: e.newLanguage })),
  );
  { const off = persianAwareness.onDidChange((m) => m === model && patchDoc(key, { persian: true })); doc.disposables.push({ dispose: off }); }
  docEvents.opened.fire(doc);
  enforceModelCap();
  return doc;
}

/** Applies `.editorconfig` indentation (or defaults + detection) to a model. */
export function applyEditorConfig(doc: Doc, large: LargeMode = getDocState(doc.path)?.large ?? 'normal'): void {
  const s = getEditorSettings();
  const p = doc.props;
  const hasIndent = p.indent_style !== undefined || p.indent_size !== undefined || p.tab_width !== undefined;
  if (!hasIndent) {
    doc.model.updateOptions({ tabSize: s.tabSize, indentSize: s.tabSize, insertSpaces: s.insertSpaces, trimAutoWhitespace: true });
    if (large === 'normal') doc.model.detectIndentation(s.insertSpaces, s.tabSize);
    return;
  }
  const size = typeof p.indent_size === 'number' ? p.indent_size : undefined;
  const tab = p.tab_width ?? size ?? s.tabSize;
  const insertSpaces = p.indent_style ? p.indent_style === 'space' : s.insertSpaces;
  doc.model.updateOptions({ tabSize: tab, indentSize: size ?? 'tabSize', insertSpaces, trimAutoWhitespace: true });
}

export async function refreshEditorConfig(): Promise<void> {
  const r = await getEditorConfig();
  await Promise.all(
    listDocs().map(async (d) => {
      d.props = await r.resolve(d.path).catch(() => d.props);
      applyEditorConfig(d);
    }),
  );
}

/** Replaces the model content from disk (keeps undo history); clean afterwards. */
export async function reloadDoc(path: string, forced?: EncodingId): Promise<void> {
  const doc = getDoc(path);
  if (!doc) return;
  const platform = await platformReady;
  const [bytes, st] = await Promise.all([platform.fs.readBytes(path), platform.fs.stat(path)]);
  const decoded = decodeBytes(bytes, forced);
  const monaco = await loadMonaco();
  doc.model.pushEditOperations([], [{ range: doc.model.getFullModelRange(), text: decoded.text }], () => null);
  doc.model.pushStackElement();
  doc.savedVersion = doc.model.getAlternativeVersionId();
  doc.mtimeMs = st?.mtimeMs ?? doc.mtimeMs;
  if (/\r\n/.test(decoded.text.slice(0, 4096))) doc.model.setEOL(monaco.editor.EndOfLineSequence.CRLF);
  persianAwareness.reset(doc.model, decoded.text);
  patchDoc(doc.key, {
    encoding: decoded.encoding, bom: decoded.bom, dirty: false, external: 'none', persian: persianAwareness.has(doc.model),
    eol: doc.model.getEOL() === '\r\n' ? 'CRLF' : 'LF', sizeBytes: bytes.length,
  });
  docEvents.dirtyChanged.fire(doc);
}

// ---------- lifecycle ----------
export function disposeDoc(path: string): void {
  const key = docKey(path);
  const doc = live.get(key);
  if (!doc) return;
  if (doc.graceTimer) clearTimeout(doc.graceTimer);
  doc.disposables.forEach((d) => d.dispose());
  doc.model.dispose();
  live.delete(key);
  useDocs.setState((s) => {
    const docs = { ...s.docs };
    delete docs[key];
    return { docs };
  });
  docEvents.disposed.fire(key);
}

/** Ref-counting by tabs: called when a tab closes. The model is disposed after a grace period if nothing uses it. */
export function releaseDoc(path: string): void {
  const doc = getDoc(path);
  if (!doc || isPathOpen(path)) return;
  if (doc.graceTimer) clearTimeout(doc.graceTimer);
  doc.graceTimer = setTimeout(() => {
    if (!isPathOpen(path) && !getDocState(path)?.dirty) disposeDoc(path);
  }, GRACE_MS);
}

/** Keeps at most `maxLiveModels` models: unloads least-recently-used clean models that are not on screen. */
export function enforceModelCap(): void {
  const max = getEditorSettings().maxLiveModels;
  if (live.size <= max) return;
  const g = useGroups.getState();
  const visible = new Set(Object.values(g.groups).flatMap((x) => (x.active ? [docKey(x.active)] : [])));
  const candidates = Array.from(live.values())
    .filter((d) => !visible.has(d.key) && !getDocState(d.path)?.dirty)
    .sort((a, b) => a.lastUsed - b.lastUsed);
  for (const d of candidates) {
    if (live.size <= max) break;
    disposeDoc(d.path);
    log.info(`unloaded ${d.path} (model cap ${max})`);
  }
}

export function touchDoc(path: string): void {
  const d = getDoc(path);
  if (d) d.lastUsed = Date.now();
}

export function openPathsForSession(): string[] {
  return allOpenPaths();
}

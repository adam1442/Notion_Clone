import { track } from '@/core/registrationScope';
import type { editor, IDisposable } from 'monaco-editor';
import { Emitter } from '@/core/events';
import { getSetting } from '@/features/settings/api';
import { platformReady } from '@/app/services';
import { createLogger } from '@/core/log';
import { notify } from '@/state/notifications.store';
import { getEditorSettings } from '../editorSettings';
import { encodeText, type EncodingId } from '../io/encoding';
import { loadMonaco } from '../monaco/loader';
import { docEvents, getDoc, getDocState, listDocs, patchDoc, useDocs } from './documents';

const log = createLogger('editor.save');

export interface FormatterContext {
  path: string;
  model: editor.ITextModel;
}
type Formatter = (ctx: FormatterContext) => void | Promise<void>;
const formatters: Formatter[] = [];

/** Format-on-save hook: agent 3 registers the Roslyn formatter here (it applies its edits to `ctx.model`). */
export function registerFormatter(fn: Formatter): IDisposable {
  formatters.push(fn);
  return track({ dispose: () => void formatters.splice(formatters.indexOf(fn), 1) });
}

/** Fired after every successful save with the exact bytes written (Local History, format-on-save follow-ups). */
export const saveEvents = { afterSave: new Emitter<{ path: string; bytes: Uint8Array }>() };

export interface SaveOptions {
  encoding?: EncodingId;
  bom?: boolean;
  /** Skip format / trim / final newline (used by "Save with encoding"). */
  raw?: boolean;
}

/** Trailing-whitespace and final-newline edits are applied as a normal (undoable) edit BEFORE encoding. */
async function applyWhitespaceEdits(path: string): Promise<void> {
  const doc = getDoc(path);
  if (!doc) return;
  const monaco = await loadMonaco();
  const s = getEditorSettings();
  const trim = doc.props.trim_trailing_whitespace ?? s.trimWhitespace;
  const finalNl = doc.props.insert_final_newline ?? s.finalNewline;
  const model = doc.model;
  const ops: editor.IIdentifiedSingleEditOperation[] = [];
  if (trim) for (const m of model.findMatches('[ \\t]+$', false, true, false, null, false)) ops.push({ range: m.range, text: '' });
  if (finalNl) {
    const last = model.getLineCount();
    const col = model.getLineMaxColumn(last);
    if (col > 1) ops.push({ range: new monaco.Range(last, col, last, col), text: model.getEOL() });
  }
  if (ops.length) {
    model.pushStackElement();
    model.pushEditOperations([], ops, () => null);
    model.pushStackElement();
  }
}

export async function saveDoc(path: string, opts: SaveOptions = {}): Promise<boolean> {
  const doc = getDoc(path);
  const st = getDocState(path);
  if (!doc || !st) return false;
  if (st.readOnly) {
    notify({ kind: 'warning', title: 'Cannot save', message: `${path} is read-only.`, timeoutMs: 3000 });
    return false;
  }
  try {
    const monaco = await loadMonaco();
    const platform = await platformReady;
    if (!opts.raw) {
      if (getEditorSettings().formatOnSave || getSetting<string>('format.onSave') !== 'off') {
        for (const f of formatters) {
          try {
            await f({ path, model: doc.model });
          } catch (err) {
            log.warn('formatter failed', err);
          }
        }
      }
      await applyWhitespaceEdits(path);
    }
    const encoding = opts.encoding ?? st.encoding;
    const bom = opts.bom ?? st.bom;
    const text = doc.model.getValue(monaco.editor.EndOfLinePreference.TextDefined);
    const { bytes, lossy, substituted } = encodeText(text, encoding, bom);
    if (substituted) {
      notify({ kind: 'info', title: 'Persian letters substituted', message: `${substituted} character(s) (ی/ک) were saved as their Arabic forms (ي/ك) because ${encoding} has no Persian variants.` });
    }
    if (lossy > 0) {
      notify({ kind: 'warning', title: 'Some characters were replaced', message: `${lossy} character(s) cannot be represented in ${encoding} and were saved as “?”.` });
    }
    await platform.fs.writeBytes(path, bytes, { atomic: true });
    const after = await platform.fs.stat(path);
    doc.mtimeMs = after?.mtimeMs ?? Date.now();
    doc.savedVersion = doc.model.getAlternativeVersionId();
    patchDoc(doc.key, { dirty: false, encoding, bom, external: 'none', sizeBytes: bytes.length });
    docEvents.dirtyChanged.fire(doc);
    saveEvents.afterSave.fire({ path, bytes });
    return true;
  } catch (err) {
    log.error('save failed', err);
    notify({ kind: 'error', title: 'Save failed', message: err instanceof Error ? err.message : String(err) });
    return false;
  }
}

export async function saveAll(): Promise<number> {
  const dirty = Object.values(useDocs.getState().docs).filter((d) => d.dirty && !d.readOnly);
  let saved = 0;
  for (const d of dirty) if (await saveDoc(d.path)) saved++;
  return saved;
}

/** Autosave: "on window blur" (default) or "after N seconds idle". Timers only exist while edits are pending. */
export function installAutosave(): () => void {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const onBlur = (): void => {
    if (getEditorSettings().autosave === 'onBlur') void saveAll();
  };
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') onBlur();
  };
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibility);
  const off = docEvents.contentChanged.event((doc) => {
    const s = getEditorSettings();
    if (s.autosave !== 'afterDelay') return;
    const prev = timers.get(doc.key);
    if (prev) clearTimeout(prev);
    timers.set(
      doc.key,
      setTimeout(() => {
        timers.delete(doc.key);
        if (getDocState(doc.path)?.dirty) void saveDoc(doc.path);
      }, s.autosaveDelay * 1000),
    );
  });
  return () => {
    window.removeEventListener('blur', onBlur);
    document.removeEventListener('visibilitychange', onVisibility);
    off();
    timers.forEach(clearTimeout);
  };
}

export function dirtyPaths(): string[] {
  return listDocs().filter((d) => getDocState(d.path)?.dirty).map((d) => d.path);
}

/**
 * The single write path of the MSBuild editors: Local History snapshot → minimal edit of the open Monaco model
 * (dirty-aware) or of the file on disk (BOM and EOL kept) → project model reload.
 */
import { platform } from '@/app/services';
import { getDoc, getDocState } from '@/features/editor/service/documents';
import { saveDoc } from '@/features/editor/service/saveService';
import { historyHooks } from '@/features/history/hooks';
import { notify } from '@/state/notifications.store';
import { reloadProject } from '../projectStore';
import { MsbuildXmlEditor, type EditResult } from './editor';
import { diffRange } from './format';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { ignoreBOM: true });

/** Current text of a file: the open (possibly dirty) buffer, otherwise the disk content with its BOM char kept. */
export async function readFileText(path: string): Promise<{ text: string; open: boolean; dirty: boolean }> {
  const doc = getDoc(path);
  if (doc) return { text: doc.model.getValue(), open: true, dirty: !!getDocState(path)?.dirty };
  const bytes = await platform().fs.readBytes(path);
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) throw new Error('UTF-16 files are not supported by the visual editors; edit the file in the text editor.');
  return { text: decoder.decode(bytes), open: false, dirty: false };
}

export async function readFileTextSafe(path: string): Promise<string | null> {
  try { return (await readFileText(path)).text; } catch { return null; }
}

/** Replaces the text of a file through the normal model/disk path. Returns an error message or null. */
export async function writeFileText(path: string, next: string, label: string): Promise<string | null> {
  const cur = await readFileText(path);
  if (cur.text === next) return null;
  await historyHooks.beforeOperation(label, [path]);
  const doc = getDoc(path);
  if (doc) {
    const d = diffRange(cur.text, next);
    if (!d) return null;
    const a = doc.model.getPositionAt(d.start);
    const b = doc.model.getPositionAt(d.end);
    doc.model.pushStackElement();
    doc.model.pushEditOperations([], [{ range: { startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }, text: d.text }], () => null);
    doc.model.pushStackElement();
    if (!cur.dirty) await saveDoc(path, { raw: true });
    else notify({ kind: 'info', title: 'Project file', message: 'The change was applied to the open editor buffer (unsaved). Save the file to write it to disk.' });
    return null;
  }
  try {
    await platform().fs.writeBytes(path, encoder.encode(next));
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  return null;
}

/** Runs `fn` on an editor over the file text and writes the result when it changed. */
export async function editProjectFile(path: string, label: string, fn: (ed: MsbuildXmlEditor) => EditResult | void): Promise<EditResult> {
  let cur;
  try { cur = await readFileText(path); } catch (e) { return { ok: false, changed: false, error: e instanceof Error ? e.message : String(e) }; }
  const ed = new MsbuildXmlEditor(cur.text);
  const r = fn(ed) ?? { ok: true, changed: ed.text !== cur.text };
  if (!r.ok) return r;
  if (ed.text === cur.text) return { ok: true, changed: false };
  const err = await writeFileText(path, ed.text, label);
  if (err) return { ok: false, changed: false, error: err };
  if (/\.(cs|vb|fs)proj$/i.test(path)) void reloadProject(path).catch(() => undefined);
  return { ok: true, changed: true };
}

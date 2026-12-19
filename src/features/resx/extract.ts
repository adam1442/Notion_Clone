import type * as Monaco from 'monaco-editor';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { getDoc } from '@/features/editor/service/documents';
import { computeNamespace } from '@/features/project/namespaceService';
import { projectService } from '@/features/project/projectService';
import { readFileText, writeFileText } from '@/features/project/msbuildxml/io';
import { getSetting } from '@/features/settings/api';
import { basename, dirname, join } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { designerClassName, propertyNames } from './designer';
import { generateDesignerFor, planDesigner } from './designerService';
import { suggestKey, uniqueKey, type KeyStyle } from './keys';
import { parseResx } from './resxDoc';
import { candidateAt, xmlnsFor } from './extractScan';
import { addEntry } from './resxEdit';
import { createResxFile, listGroups, type GroupInfo } from './resxGroup';
import { NEW_RESX } from './template';

export interface ExtractChoice { group: GroupInfo; key: string; value: string }

async function projectGroups(path: string): Promise<{ groups: GroupInfo[]; projectDir: string | null }> {
  const project = await projectService.ensureProjectForFile(path);
  if (!project) return { groups: [], projectDir: null };
  const dir = dirname(project.path);
  return { groups: await listGroups(dir, new AbortController().signal).catch(() => []), projectDir: dir };
}

export async function runExtract(): Promise<void> {
  const ed = EditorService.activeEditor;
  const path = EditorService.activePath;
  const model = ed?.getModel();
  const pos = ed?.getPosition();
  if (!ed || !path || !model || !pos) return void notify({ kind: 'info', title: 'Extract to resource', message: 'Place the caret in a C# string literal or a XAML Content / Text / Header / ToolTip / Title value.' });
  const text = model.getValue();
  const sel = ed.getSelection();
  const cand = candidateAt(path, text, model.getOffsetAt(sel && !sel.isEmpty() ? sel.getStartPosition() : pos));
  if (!cand) return void notify({ kind: 'info', title: 'Extract to resource', message: 'No extractable string at the caret (interpolated/raw strings and markup extensions are skipped).' });
  const { groups, projectDir } = await projectGroups(path);
  if (!projectDir) return void notify({ kind: 'warning', title: 'Extract to resource', message: 'This file does not belong to a loaded project.' });
  const style = getSetting<KeyStyle>('resx.keyNaming');
  const { pickExtraction } = await import('./extractDialog');
  const choice = await pickExtraction({ groups, projectDir, value: cand.value, suggested: suggestKey(cand.value, style), isXaml: cand.kind === 'xaml' });
  if (!choice) return;
  const { group } = choice;
  const fs = platform().fs;
  if (!(await fs.stat(group.neutral))) {
    await fs.mkdir(dirname(group.neutral), true);
    await createResxFile(group.neutral, NEW_RESX);
  }
  const cur = (await readFileText(group.neutral)).text;
  const d = parseResx(cur);
  const same = d.entries.find((e) => e.name === choice.key && e.isString && e.value === choice.value);
  const key = same ? choice.key : uniqueKey(choice.key, new Set(d.entries.map((e) => e.name)));
  if (!same) {
    const err = await writeFileText(group.neutral, addEntry(cur, key, choice.value, '', getSetting<string>('resx.insertOrder') === 'file' ? 'file' : 'alphabetical'), 'Extract to resource');
    if (err) return void notify({ kind: 'error', title: 'Extract to resource', message: err });
  }
  const out = await generateDesignerFor(group.neutral, { silent: true, withMetadata: true });
  const plan = await planDesigner(group.neutral);
  if (!plan || out === 'error' || out === 'cancelled') return void notify({ kind: 'warning', title: 'Extract to resource', message: 'The entry was added, but the Designer was not generated (see Generate Designer).' });
  const ns = (await computeNamespace(plan.designerPath)).namespace;
  const cls = designerClassName(basename(plan.neutral, '.resx'));
  const prop = propertyNames([...parseResx((await readFileText(group.neutral)).text).entries.filter((e) => e.isString).map((e) => e.name)], cls).get(key) ?? key;
  const doc = getDoc(path);
  if (!doc) return;
  const m = doc.model;
  const at = (o: number): Monaco.IPosition => m.getPositionAt(o);
  const rng = (a: number, b: number): Monaco.IRange => ({ startLineNumber: at(a).lineNumber, startColumn: at(a).column, endLineNumber: at(b).lineNumber, endColumn: at(b).column });
  const edits: Monaco.editor.IIdentifiedSingleEditOperation[] = [];
  if (cand.kind === 'xaml') {
    const x = xmlnsFor(text, ns);
    edits.push({ range: rng(cand.start, cand.end), text: `{x:Static ${x.prefix}:${cls}.${prop}}` });
    if (x.edit) edits.push({ range: rng(x.edit.offset, x.edit.offset), text: x.edit.text });
  } else {
    edits.push({ range: rng(cand.start, cand.end), text: `${cls}.${prop}` });
    const own = (await computeNamespace(path)).namespace;
    if (ns && own !== ns && !own.startsWith(`${ns}.`) && !new RegExp(`^\\s*using\\s+${ns.replace(/\./g, '\\.')}\\s*;`, 'm').test(text)) {
      const usings = [...text.matchAll(/^[ \t]*using\s+[^=;(]+;[ \t]*\r?$/gm)];
      const eol = text.includes('\r\n') ? '\r\n' : '\n';
      const last = usings[usings.length - 1];
      const insAt = last ? last.index + last[0].replace(/\r$/, '').length : 0;
      edits.push({ range: rng(insAt, insAt), text: last ? `${eol}using ${ns};` : `using ${ns};${eol}` });
    }
  }
  m.pushStackElement();
  m.pushEditOperations([], edits, () => null);
  m.pushStackElement();
  notify({ kind: 'success', title: 'Extracted to resource', message: `${cls}.${prop} · ${basename(group.neutral)}`, timeoutMs: 3500 });
}

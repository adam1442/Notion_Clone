import { createElement as h } from 'react';
import { platform } from '@/app/services';
import { EditorService } from '@/features/editor/service/EditorService';
import { getDoc } from '@/features/editor/service/documents';
import { useGroups } from '@/features/editor/service/groupsStore';
import { saveDoc } from '@/features/editor/service/saveService';
import { confirmDialog } from '@/features/project/dialogs';
import { readText } from '@/platform/fsUtils';
import { notify } from '@/state/notifications.store';
import { getRuntime } from '../xaml/project/runtime/service';
import { planEnableBindingOutput } from './enableOutput';

const APP_FILE = /(^|\/)App\.xaml\.cs$/i;

/** Finds the hand-written part of the `App : Application` class (runtime index first, then the active file). */
async function findAppFile(): Promise<string | undefined> {
  const g = useGroups.getState();
  const active = g.groups[g.focused]?.active ?? undefined;
  if (active && APP_FILE.test(active)) return active;
  const rt = getRuntime();
  for (const p of rt?.allProjects() ?? []) {
    for (const t of p.cs.typesByName('App')) {
      const part = t.parts.find((x) => !/\.g(?:\.i)?\.cs$/i.test(x.file) && (APP_FILE.test(x.file) || x.bases.some((b) => /Application$/.test(b))));
      if (part) return part.file;
    }
  }
  return active && /\.cs$/i.test(active) ? active : undefined;
}

/** “Enable WPF binding error output”: previews, snapshots Local History, inserts the guarded block and saves. Idempotent. */
export async function runEnableBindingOutput(): Promise<void> {
  const path = await findAppFile();
  if (!path) {
    notify({ kind: 'warning', title: 'App class not found', message: 'Open App.xaml.cs (or a WPF solution) and run the action again.', timeoutMs: 5000 });
    return;
  }
  const open = getDoc(path);
  const text = open ? open.model.getValue() : await readText(platform().fs, path);
  const plan = planEnableBindingOutput(text);
  if (!plan) {
    notify({ kind: 'warning', title: 'No “App” class in this file', message: path, timeoutMs: 5000 });
    return;
  }
  if (plan.already) {
    notify({ kind: 'info', title: 'Binding error output is already enabled', message: path.slice(path.lastIndexOf('/') + 1), timeoutMs: 3500 });
    return;
  }
  const yes = await confirmDialog({
    title: 'Enable WPF binding error output?',
    confirmLabel: 'Insert',
    message: h('div', null,
      h('div', null, `Changes to ${path.slice(path.lastIndexOf('/') + 1)}:`),
      h('ul', { style: { margin: '6px 0 6px 18px' } }, ...plan.summary.map((s, i) => h('li', { key: i }, s))),
      h('pre', { style: { margin: 0, padding: 8, maxHeight: 220, overflow: 'auto', fontSize: 12, background: 'var(--hover)' } }, plan.block),
      h('div', { style: { marginTop: 6, opacity: 0.75 } }, 'A Local History snapshot is taken first. The code only runs in DEBUG builds and writes WPF binding traces to the console so the Binding Errors window can read them.')),
  });
  if (!yes) return;
  try {
    const history = await import('../history/service');
    await history.snapshotPaths([path], 'before', { label: 'Before enabling WPF binding error output' });
  } catch {
    notify({ kind: 'warning', title: 'Local History snapshot failed', message: 'Continuing without a snapshot.', timeoutMs: 3000 });
  }
  await EditorService.openFile(path);
  const doc = getDoc(path);
  if (!doc) {
    notify({ kind: 'error', title: 'Could not open the file for editing', message: path });
    return;
  }
  const model = doc.model;
  const ops = plan.edits.map((e) => {
    const s = model.getPositionAt(e.start);
    const en = model.getPositionAt(e.end);
    return { range: { startLineNumber: s.lineNumber, startColumn: s.column, endLineNumber: en.lineNumber, endColumn: en.column }, text: e.text };
  });
  model.pushEditOperations([], ops, () => null);
  await saveDoc(path);
  notify({ kind: 'success', title: 'Binding error output enabled', message: 'Run or Debug the app (Debug configuration); binding errors appear in the Binding Errors window.', timeoutMs: 6000 });
}

import { createElement as h } from 'react';
import type * as M from 'monaco-editor';
import { platform } from '@/app/services';
import { listDocs } from '@/features/editor/service/documents';
import { EditorService } from '@/features/editor/service/EditorService';
import { getSetting } from '@/features/settings/api';
import { confirmDialog } from '@/features/project/dialogs';
import { useProjects } from '@/features/project/projectStore';
import type { ProjectModel } from '@/features/project/types';
import type { ListPopupItem } from '@/features/search/popupStore';
import { notify } from '@/state/notifications.store';
import { compute, listOffers, type Offer } from './engine';
import { detectIndent, type RefactorCtx } from './text';

const norm = (p: string): string => p.replace(/\\/g, '/').toLowerCase();

/** Nearest project (longest directory prefix) that owns `path`. */
export function owningProject(path: string): ProjectModel | undefined {
  const f = norm(path);
  let best: ProjectModel | undefined;
  let len = -1;
  for (const m of Object.values(useProjects.getState().models)) {
    const dir = norm(m.path).replace(/\/[^/]*$/, '/');
    if (f.startsWith(dir) && dir.length > len) { best = m; len = dir.length; }
  }
  return best;
}

export const pathOfModel = (model: M.editor.ITextModel): string | undefined => listDocs().find((d) => d.model === model)?.path;

export function buildCtx(model: M.editor.ITextModel, path: string): RefactorCtx {
  const text = model.getValue();
  const proj = owningProject(path);
  const o = model.getOptions();
  const nullable = /^\s*#nullable\s+enable/m.test(text) ? true : /^\s*#nullable\s+disable/m.test(text) ? false : (proj?.nullable ?? false);
  const toolkit = proj ? proj.packageRefs.some((r) => /^CommunityToolkit\.Mvvm$/i.test(r.id)) : text.includes('CommunityToolkit.Mvvm');
  return { text, path, nullable, implicitUsings: proj?.implicitUsings ?? false, toolkit, eol: model.getEOL(), indent: o.insertSpaces ? ' '.repeat(o.indentSize || o.tabSize) : detectIndent(text) === '\t' ? '\t' : '\t' };
}

const opts = (): { canExecute: boolean } => ({ canExecute: getSetting<boolean>('refactor.mvvm.commandCanExecute') !== false });
export const mvvmEnabled = (): boolean => getSetting<boolean>('refactor.mvvm.enabled') !== false;

export function offersFor(model: M.editor.ITextModel, selStart: number, selEnd: number): Offer[] {
  const path = pathOfModel(model);
  if (!path || model.getValueLength() > 400_000) return [];
  return listOffers(buildCtx(model, path), selStart, selEnd, opts());
}

export async function runMvvm(model: M.editor.ITextModel, id: string, selStart: number, selEnd: number): Promise<void> {
  const path = pathOfModel(model);
  if (!path) return;
  let res = compute(buildCtx(model, path), id, selStart, selEnd, opts());
  if ('error' in res) { notify({ kind: 'warning', title: 'Refactoring not applied', message: res.error, timeoutMs: 3500 }); return; }
  if (res.needsPackage) {
    const proj = owningProject(path);
    if (!proj) { notify({ kind: 'error', title: 'CommunityToolkit.Mvvm', message: 'No project owns this file, so the package cannot be added.' }); return; }
    const yes = await confirmDialog({ title: 'Add CommunityToolkit.Mvvm?', message: `The project “${proj.name}” does not reference CommunityToolkit.Mvvm. Add the NuGet package (dotnet add package + restore) and then apply the refactoring?`, confirmLabel: 'Add Package and Continue' });
    if (!yes) return;
    const { NuGetService } = await import('@/features/nuget/nugetService');
    if (!(await NuGetService.install(proj.path, 'CommunityToolkit.Mvvm'))) return;
  } else if (getSetting<boolean>('refactor.mvvm.preview') !== false && (res.summary.length > 1 || res.edits.length > 2)) {
    const yes = await confirmDialog({ title: 'Apply refactoring?', message: h('div', null, h('div', null, 'The following changes will be made:'), h('ul', { style: { margin: '6px 0 0 18px' } }, ...res.summary.map((s, i) => h('li', { key: i }, s)))), confirmLabel: 'Apply' });
    if (!yes) return;
  }
  // Re-read the buffer: the dialogs / restore above are asynchronous and the user may have typed.
  const ctx = buildCtx(model, path);
  if (res.needsPackage) ctx.toolkit = true;
  res = compute(ctx, id, selStart, selEnd, opts());
  if ('error' in res) { notify({ kind: 'warning', title: 'Refactoring not applied', message: res.error, timeoutMs: 3500 }); return; }
  if (res.newFile) {
    const fs = platform().fs;
    if (await fs.stat(res.newFile.path).catch(() => null)) notify({ kind: 'info', title: 'RelayCommand.cs already exists', message: res.newFile.path, timeoutMs: 3500 });
    else { await fs.writeBytes(res.newFile.path, new TextEncoder().encode(res.newFile.text)); notify({ kind: 'success', title: 'Created RelayCommand.cs', message: res.newFile.path, timeoutMs: 3000 }); }
  }
  if (res.edits.length) {
    model.pushStackElement();
    model.pushEditOperations([], res.edits.map((e) => {
      const s = model.getPositionAt(e.start);
      const en = model.getPositionAt(e.end);
      return { range: { startLineNumber: s.lineNumber, startColumn: s.column, endLineNumber: en.lineNumber, endColumn: en.column }, text: e.text };
    }), () => null);
    model.pushStackElement();
  }
}

/** Entries for the “Refactor This…” popup. */
export function mvvmRefactorItems(): ListPopupItem[] {
  const ed = EditorService.activeEditor;
  const model = ed?.getModel();
  const sel = ed?.getSelection();
  if (!mvvmEnabled() || !ed || !model || !sel || model.getLanguageId() !== 'csharp') return [];
  const s = model.getOffsetAt(sel.getStartPosition());
  const e = model.getOffsetAt(sel.getEndPosition());
  return offersFor(model, s, e).map((o): ListPopupItem => ({ id: `mvvm:${o.id}`, label: o.title, detail: 'MVVM', icon: 'pencil', run: () => void runMvvm(model, o.id, s, e) }));
}

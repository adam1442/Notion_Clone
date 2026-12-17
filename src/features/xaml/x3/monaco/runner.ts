import type * as Monaco from 'monaco-editor';
import { applyWorkspaceEdit } from '@/features/lsp/applyWorkspaceEdit';
import { promptText } from '@/features/git/ui/prompts';
import { fromFileUri } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import type { Catalog } from '../../catalog/catalog';
import { parseXaml } from '../../parser/parse';
import type { XamlLanguageServiceLike } from '../../adapterTypes';
import { envFor } from '../../project/providers/envRegistry';
import { toWorkspaceEdit } from '../../project/runtime/edits';
import { getRuntime, type WpfRuntime } from '../../project/runtime/service';
import { actionById } from '../refactor/registry';
import type { RefCtx, RefIO } from '../refactor/types';
import { detectEol, detectUnit } from '../refactor/util';
import { getRefactorSettings } from '../settings';
import { showPick } from '../ui/PickDialog';

export interface RunEnv {
  monaco: typeof Monaco;
  service: XamlLanguageServiceLike;
  catalog: Catalog;
  featuresOn(model: Monaco.editor.ITextModel): boolean;
}

let current: RunEnv | null = null;
export const setRunEnv = (e: RunEnv | null): void => void (current = e);
export const getRunEnv = (): RunEnv | null => current;

export const dialogIO: RefIO = {
  ask: (o) => promptText({ title: o.title, label: o.label, initial: o.initial, validate: o.validate ?? undefined }),
  pick: showPick,
};

/** Refactoring context for a Monaco model and an offset selection (open document text is the source of truth). */
export function buildCtx(env: RunEnv, model: Monaco.editor.ITextModel, start: number, end: number): RefCtx {
  const text = model.getValue();
  const doc = env.service.parse(text, model.getVersionId(), model.uri.toString());
  const path = fromFileUri(model.uri.toString());
  const rt: WpfRuntime | null = getRuntime();
  const penv = envFor(doc, env.catalog);
  return {
    path, text, doc, start, end, eol: model.getEOL() === '\r\n' ? '\r\n' : detectEol(text), unit: detectUnit(text), settings: getRefactorSettings(),
    project: penv?.p, env: penv,
    async readText(p) {
      const open = env.monaco.editor.getModels().find((m) => fromFileUri(m.uri.toString()) === p);
      return open ? open.getValue() : rt?.readText(p);
    },
    async loadTarget(p) {
      const t = p === path ? text : await this.readText?.(p);
      return t === undefined ? undefined : { path: p, text: t, doc: parseXaml(t, 0) };
    },
  };
}

/** Plans and applies one refactoring (single undo step; multi-file edits get the usual “Undo” toast). */
export async function runRefactor(env: RunEnv, id: string, model: Monaco.editor.ITextModel, start: number, end: number): Promise<boolean> {
  const action = actionById(id);
  const rt = getRuntime();
  if (!action) return false;
  const ctx = buildCtx(env, model, start, end);
  if (!action.available(ctx)) {
    notify({ kind: 'info', title: action.title, message: 'Not available at the caret.', timeoutMs: 3000 });
    return false;
  }
  let plan;
  try {
    plan = await action.plan(ctx, dialogIO);
  } catch (e) {
    notify({ kind: 'error', title: action.title, message: String((e as Error).message ?? e) });
    return false;
  }
  if (!plan || !plan.changes.length) return false;
  if (!rt) {
    notify({ kind: 'warning', title: action.title, message: 'The XAML project service is not running yet.' });
    return false;
  }
  const edit = await toWorkspaceEdit(rt, plan.changes);
  if (!edit) {
    notify({ kind: 'error', title: action.title, message: 'Could not read one of the files that must change.' });
    return false;
  }
  const files = new Set(plan.changes.map((c) => c.path)).size;
  await applyWorkspaceEdit(edit, { label: plan.message ?? action.title, verb: action.title, toast: files > 1 });
  if (plan.warnings?.length) notify({ kind: 'warning', title: action.title, message: plan.warnings.join('\n'), timeoutMs: 8000 });
  return true;
}

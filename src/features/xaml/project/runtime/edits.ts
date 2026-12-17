import { applyWorkspaceEdit } from '@/features/lsp/applyWorkspaceEdit';
import type { TextEdit, WorkspaceEdit } from '@/features/lsp/types';
import { useGroups } from '@/features/editor/service/groupsStore';
import { toFileUri } from '@/platform/path';
import { notify } from '@/state/notifications.store';
import { handlerTarget, planHandlerInsertion } from '../eventHandlers';
import type { CreateHandlerArgs } from '../providers/completeEvents';
import type { WpfRuntime } from './service';

export const activePath = (): string | null => {
  const s = useGroups.getState();
  return s.groups[s.focused]?.active ?? null;
};

/** Offset → LSP position (UTF-16 units, as Monaco and the LSP both count). */
export function lineStarts(text: string): number[] {
  const starts = [0];
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}

export function posAt(starts: number[], offset: number): { line: number; character: number } {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo, character: offset - starts[lo] };
}

export interface OffsetChange {
  path: string;
  start: number;
  end: number;
  text: string;
}

/** Groups offset-based changes per file into one LSP WorkspaceEdit (texts come from open models or disk). */
export async function toWorkspaceEdit(rt: WpfRuntime, changes: OffsetChange[]): Promise<WorkspaceEdit | null> {
  const byFile = new Map<string, OffsetChange[]>();
  for (const c of changes) byFile.set(c.path, [...(byFile.get(c.path) ?? []), c]);
  const out: Record<string, TextEdit[]> = {};
  for (const [path, list] of byFile) {
    const text = await rt.readText(path);
    if (text === undefined) return null;
    const starts = lineStarts(text);
    out[toFileUri(path)] = list.map((c) => ({ range: { start: posAt(starts, c.start), end: posAt(starts, c.end) }, newText: c.text }));
  }
  return { changes: out };
}

/** Command behind the “<New> Create event handler” completion item and the quick fix. */
export async function createHandler(rt: WpfRuntime, args: CreateHandlerArgs): Promise<boolean> {
  const active = activePath();
  const p = (active ? rt.projectFor(active) : undefined) ?? rt.allProjects().find((x) => x.cs.getType(args.className));
  if (!p) {
    notify({ kind: 'warning', title: 'Create event handler', message: 'No WPF project index is available for this file.' });
    return false;
  }
  const target = handlerTarget(p, args.className);
  if (!target) {
    notify({ kind: 'warning', title: 'Create event handler', message: `The code-behind class ${args.className} was not found.` });
    return false;
  }
  const text = await rt.readText(target.file);
  if (text === undefined) return false;
  const plan = planHandlerInsertion(p, target.file, text, { className: args.className, handlerName: args.handlerName, argsType: args.argsType, async: args.async });
  if ('error' in plan) {
    notify({ kind: 'info', title: 'Create event handler', message: plan.error });
    return false;
  }
  const edit = await toWorkspaceEdit(rt, plan.edits.map((e) => ({ path: target.file, start: e.start, end: e.end, text: e.text })));
  if (!edit) return false;
  const res = await applyWorkspaceEdit(edit, { label: `Create event handler ${args.handlerName}`, toast: false });
  if (res.applied) notify({ kind: 'info', title: 'Event handler created', message: `${args.handlerName} added to ${target.file.split(/[\\/]/).pop()}` });
  return res.applied;
}

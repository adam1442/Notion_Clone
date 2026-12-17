import { EditorService } from '@/features/editor/service/EditorService';
import { showContextMenu, type MenuItem } from '@/ui/contextMenu';
import { notify } from '@/state/notifications.store';
import { extname } from '@/platform/path';
import { parseXaml } from '../../parser/parse';
import type { ProjEnv } from '../core/project';
import { relatedFromCs, relatedFromXaml, type RelatedKind, type RelatedTarget } from '../providers/related';
import { activePath, lineStarts, posAt } from './edits';
import { getRuntime } from './service';

export type RelatedAction = RelatedKind | 'any';

async function open(t: RelatedTarget): Promise<void> {
  const rt = getRuntime();
  const text = rt && t.offset > 0 ? await rt.readText(t.path) : undefined;
  const pos = text ? posAt(lineStarts(text), t.offset) : undefined;
  await EditorService.openFile(t.path, pos ? { line: pos.line + 1, column: pos.character + 1 } : {});
}

/** Go to Related: XAML ↔ code-behind ↔ view model ↔ resource dictionaries. */
export async function goRelated(kind: RelatedAction): Promise<void> {
  const rt = getRuntime();
  const path = activePath();
  if (!rt || !path) return void notify({ kind: 'info', title: 'Go to Related', message: 'Open a XAML or C# file of a WPF project first.' });
  const p = await rt.ensureProject(path);
  if (!p) return void notify({ kind: 'info', title: 'Go to Related', message: 'This file does not belong to a WPF project.' });
  const text = await rt.readText(path);
  if (text === undefined) return;
  const isXaml = extname(path).toLowerCase() === '.xaml';
  const doc = parseXaml(isXaml ? text : '', 0);
  const env: ProjEnv = { p, path, doc, cat: rt.catalog, settings: { bindingDiagnostics: 'hint', resourceDiagnostics: 'warning' } };
  let targets = isXaml ? relatedFromXaml(env) : relatedFromCs(env, path);
  if (kind !== 'any') targets = targets.filter((t) => t.kind === kind || (kind === 'codeBehind' && t.kind === 'xaml') || (kind === 'viewModel' && t.kind === 'view'));
  if (!targets.length) return void notify({ kind: 'info', title: 'Go to Related', message: 'No related files were found.' });
  if (targets.length === 1) return open(targets[0]);
  const items: MenuItem[] = targets.map((t, i) => ({ id: `rel${i}`, label: t.label, run: () => void open(t) }));
  showContextMenu({ clientX: Math.round(window.innerWidth / 2 - 120), clientY: Math.round(window.innerHeight / 3) }, items);
}

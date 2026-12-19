import { EditorService } from '@/features/editor/service/EditorService';
import { notify } from '@/state/notifications.store';
import { writeClipboard } from '@/ui/clipboard';
import { explain, titleOf } from './explanations';
import { locateConverter, locateViewModel, type SourceLocation, type XamlCandidate } from './linker';
import type { BindingGroup } from './store';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function openLocation(l: SourceLocation): Promise<void> {
  await EditorService.openFile(l.file, { line: l.line, column: l.column });
}

export const openCandidate = (c: XamlCandidate): Promise<void> => openLocation(c);

export async function goToViewModel(g: BindingGroup): Promise<void> {
  const l = await locateViewModel(g);
  if (l) await openLocation(l);
  else notify({ kind: 'info', title: 'ViewModel type not found', message: `“${g.dataItemType || 'unknown'}” is not declared in the indexed WPF projects.`, timeoutMs: 3500 });
}

export async function goToConverter(g: BindingGroup): Promise<void> {
  const l = await locateConverter(g);
  if (l) await openLocation(l);
  else notify({ kind: 'info', title: 'Converter not found', message: g.converter ? `“${g.converter}” is not declared in the indexed projects.` : 'The message does not name a converter.', timeoutMs: 3500 });
}

/** Opens the XAML binding and runs the XAML quick-fix “Create property in ViewModel” at it. */
export async function createViewModelProperty(c: XamlCandidate): Promise<void> {
  await openCandidate(c);
  await sleep(250);
  const runner = await import('../xaml/x3/monaco/runner');
  const env = runner.getRunEnv();
  const model = EditorService.activeEditor?.getModel();
  if (!env || !model || model.getLanguageId() !== 'xaml') {
    notify({ kind: 'info', title: 'Create property', message: 'The XAML editor service is not ready yet. Put the caret in the binding and press Alt+Enter instead.', timeoutMs: 4500 });
    return;
  }
  const off = model.getOffsetAt({ lineNumber: c.line, column: c.column + 1 });
  await runner.runRefactor(env, 'xaml.createViewModelProperty', model, off, off);
}

export function copyGroup(g: BindingGroup): void {
  const text = [
    titleOf({ ...g, level: 'Error', noise: false, raw: '', dataItemType: g.dataItemType, targetPropertyType: g.targetPropertyType }),
    `Path=${g.path}; DataItem=${g.dataItemType || 'null'}; target=${g.targetElement}${g.targetName ? ` (Name=${g.targetName})` : ''}.${g.targetProperty}`,
    g.message,
    g.inner,
    explain(g),
    `Count: ${g.count}`,
  ].filter(Boolean).join('\n');
  void writeClipboard(text);
  notify({ kind: 'success', title: 'Copied', timeoutMs: 1200 });
}

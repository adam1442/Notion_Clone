import { EditorService } from '@/features/editor/service/EditorService';
import type { ListPopupItem } from '@/features/search/popupStore';
import { availableActions } from '../refactor/registry';
import { buildCtx, getRunEnv, runRefactor } from './runner';

/** XAML refactorings for the “Refactor This…” popup (empty unless a XAML editor is active and the XAML host is running). */
export function xamlRefactorItems(): ListPopupItem[] {
  const env = getRunEnv();
  const ed = EditorService.activeEditor;
  const model = ed?.getModel();
  const sel = ed?.getSelection();
  if (!env || !model || !sel || model.getLanguageId() !== 'xaml' || !env.featuresOn(model)) return [];
  const start = model.getOffsetAt(sel.getStartPosition());
  const end = model.getOffsetAt(sel.getEndPosition());
  return availableActions(buildCtx(env, model, start, end)).map((a): ListPopupItem => ({ id: `xaml:${a.id}`, label: a.title, detail: 'XAML', icon: 'pencil', run: () => void runRefactor(env, a.id, model, start, end) }));
}

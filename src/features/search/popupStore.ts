import { create } from 'zustand';
import { contextKeys } from '@/actions/contextKeys';
import type { UiIconName } from '@/ui/icons/UiIcon';

export type SeTab = 'all' | 'classes' | 'files' | 'symbols' | 'actions' | 'text';
export interface ListPopupItem {
  id: string;
  label: string;
  detail?: string;
  /** FileIcon symbol id or file name. */
  symbol?: string;
  fileName?: string;
  icon?: UiIconName;
  shortcut?: string;
  disabled?: boolean;
  /** Indent level (File Structure tree). */
  indent?: number;
  run(): void;
}
export interface ListPopupSpec {
  title: string;
  hint?: string;
  empty?: string;
  /** Static items or an async loader (shown with "Loading…"). */
  items: ListPopupItem[] | (() => Promise<ListPopupItem[]>);
  filter?: boolean;
  toggle?: { label: string; value: boolean; reload(value: boolean): Promise<ListPopupItem[]> | ListPopupItem[] };
}

export type PopupState =
  | null
  | { kind: 'se'; tab: SeTab; initial?: string }
  | { kind: 'find'; replace: boolean; initial?: string }
  | { kind: 'list'; spec: ListPopupSpec }
  | { kind: 'switcher'; reverse: boolean };

interface PopupStore { current: PopupState; token: number }
export const usePopup = create<PopupStore>(() => ({ current: null, token: 0 }));

export function openPopup(p: Exclude<PopupState, null>): void {
  usePopup.setState((s) => ({ current: p, token: s.token + 1 }));
  contextKeys.set('popupOpen', true);
  contextKeys.set('searchEverywhereOpen', p.kind === 'se');
}

export function closePopup(): void {
  if (!usePopup.getState().current) return;
  usePopup.setState({ current: null });
  contextKeys.set('popupOpen', false);
  contextKeys.set('searchEverywhereOpen', false);
}

import type { ComponentType } from 'react';
import { create } from 'zustand';
import { toDisposable } from '@/core/disposable';
import { rankIn, STATUS_WIDGET_ORDER } from './registrationOrder';
import { track } from '@/core/registrationScope';
import type { Disposable } from '@/platform/types';

export interface StatusBarWidgetDescriptor {
  id: string;
  title: string;
  align: 'left' | 'right';
  /** Ascending order, left → right within the alignment group. */
  priority: number;
  component: ComponentType;
}

interface StatusBarState {
  items: readonly StatusBarWidgetDescriptor[];
  hidden: ReadonlySet<string>;
  toggleHidden(id: string): void;
}

export const useStatusBarRegistry = create<StatusBarState>((set) => ({
  items: [],
  hidden: new Set(),
  toggleHidden: (id) =>
    set((s) => {
      const next = new Set(s.hidden);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return { hidden: next };
    }),
}));

export const statusBarWidgets = {
  register(w: StatusBarWidgetDescriptor): Disposable {
    useStatusBarRegistry.setState((s) => ({ items: [...s.items.filter((x) => x.id !== w.id), w].sort((a, b) => a.priority - b.priority || rankIn(STATUS_WIDGET_ORDER, a.id) - rankIn(STATUS_WIDGET_ORDER, b.id)) }));
    return track(
      toDisposable(() => {
        useStatusBarRegistry.setState((s) => (s.items.includes(w) ? { items: s.items.filter((x) => x !== w) } : s));
      }),
    );
  },
  /** Removes a widget again (plugins can be disabled at runtime). */
  unregister(id: string): void {
    useStatusBarRegistry.setState((s) => ({ items: s.items.filter((x) => x.id !== id) }));
  },
};

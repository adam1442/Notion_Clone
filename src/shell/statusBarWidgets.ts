import type { ComponentType } from 'react';
import { create } from 'zustand';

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
  register(w: StatusBarWidgetDescriptor): void {
    useStatusBarRegistry.setState((s) => ({ items: [...s.items.filter((x) => x.id !== w.id), w].sort((a, b) => a.priority - b.priority) }));
  },
  /** Removes a widget again (plugins can be disabled at runtime). */
  unregister(id: string): void {
    useStatusBarRegistry.setState((s) => ({ items: s.items.filter((x) => x.id !== id) }));
  },
};

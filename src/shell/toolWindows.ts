import type { ComponentType, ReactNode } from 'react';
import { create } from 'zustand';
import { toDisposable } from '@/core/disposable';
import { rankIn, TOOL_WINDOW_ORDER } from './registrationOrder';
import { track } from '@/core/registrationScope';
import type { Disposable } from '@/platform/types';
import type { UiIconName } from '@/ui/icons/UiIcon';
import type { MenuItem } from '@/ui/menuStore';

export type Anchor = 'left' | 'right' | 'bottom';

export interface ToolWindowHeaderAction {
  id: string;
  title: string;
  icon: UiIconName;
  run(): void;
}

/** Section headers of the stripe menu / Settings ▸ Tool Windows (display order). */
export const TOOL_WINDOW_CATEGORIES = ['Project', 'Code', 'Run & Debug', 'Version Control', 'Tools', 'WPF & XAML', 'Other'] as const;
export type ToolWindowCategory = (typeof TOOL_WINDOW_CATEGORIES)[number];

export interface ToolWindowDescriptor {
  id: string; // 'explorer' | 'terminal' | 'git-commit' ...
  title: string;
  /** Section in the stripe menu. REQUIRED: pick the closest one, `Other` if none fits. */
  category: ToolWindowCategory;
  /**
   * Is the icon shown in the stripe on a fresh install? Default `false` — a tool window registered by a new feature
   * is hidden from the stripe unless it sets `defaultVisible: true` (it stays reachable via Alt+N, View ▸ Tool Windows, Find Action).
   */
  defaultVisible?: boolean;
  /** One short sentence shown in the stripe tooltip. */
  description?: string;
  icon: UiIconName;
  anchor: Anchor;
  stripeGroup: 'top' | 'bottom'; // position inside the stripe
  defaultSize: number; // px
  shortcutIndex?: number; // Alt+<n>
  component: () => Promise<{ default: ComponentType }>; // lazy
  headerActions?: ToolWindowHeaderAction[];
  viewSwitcher?: {
    id: string;
    items: { id: string; title: string }[];
    /** Optional external view state (hook, called by the host). */
    useValue?: () => string;
    onSelect?: (id: string) => void;
  }; // "Explorer ▾" dropdown
  /** Extra items for the header ⋮ menu (placed above the generic ones). */
  optionsMenu?: () => MenuItem[];
  /** Optional extra node rendered in the header after the title (e.g. a counter). */
  headerExtra?: () => ReactNode;
}

interface RegistryState {
  items: readonly ToolWindowDescriptor[];
}

export const useToolWindowRegistry = create<RegistryState>(() => ({ items: [] }));

export const toolWindows = {
  /** Returns a disposer (idempotent; a no-op when the id was re-registered by someone else in the meantime). */
  register(d: ToolWindowDescriptor): Disposable {
    useToolWindowRegistry.setState((s) => ({
      items: [...s.items.filter((x) => x.id !== d.id), d].sort((a, b) => rankIn(TOOL_WINDOW_ORDER, a.id) - rankIn(TOOL_WINDOW_ORDER, b.id)),
    }));
    return track(toDisposable(() => toolWindows.unregister(d.id, d)));
  },
  unregister(id: string, only?: ToolWindowDescriptor): void {
    useToolWindowRegistry.setState((s) => {
      const items = s.items.filter((x) => x.id !== id || (only !== undefined && x !== only));
      return items.length === s.items.length ? s : { items };
    });
  },
  list(): readonly ToolWindowDescriptor[] {
    return useToolWindowRegistry.getState().items;
  },
  get(id: string): ToolWindowDescriptor | undefined {
    return useToolWindowRegistry.getState().items.find((x) => x.id === id);
  },
};

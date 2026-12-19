import { create } from 'zustand';
import { toolWindows, type Anchor } from '@/shell/toolWindows';
import {
  SIDEBAR_VERSION, migrateSidebar, moveInConfig, resolveEntry, setVisibleIn, setVisibleSet, stepInConfig,
  type MoveTarget, type SavedSidebarLayout, type StripeConfig,
} from './sidebar';
import { persistStore } from './persist';

export const DEFAULT_SIZES: Record<Anchor, number> = { left: 280, right: 300, bottom: 260 };

export interface LayoutState {
  sizes: Record<Anchor, number>;
  /** The visible tool window per anchor (one at a time, like Rider's default "Dock Pinned" mode). */
  active: Record<Anchor, string | null>;
  /** Per tool window: icon shown?, anchor, stripe group, order. Missing ids use the descriptor defaults (hidden unless `defaultVisible`). */
  stripeConfig: StripeConfig;
  /** `version` < SIDEBAR_VERSION after an upgrade → the “Customize your sidebar” dialog is pending (nothing was removed). */
  sidebar: { version: number; pending: boolean };
  setSize(anchor: Anchor, size: number): void;
  toggleToolWindow(id: string): void;
  showToolWindow(id: string): void;
  hideToolWindow(id: string): void;
  hideAll(): void;
  setStripeVisible(id: string, visible: boolean): void;
  setStripeVisibleSet(ids: ReadonlySet<string>): void;
  placeToolWindow(id: string, target: MoveTarget): void;
  stepToolWindow(id: string, dir: -1 | 1, isShown: (id: string) => boolean): void;
  resetSidebar(): void;
  finishMigration(ids: ReadonlySet<string> | null): void;
}

/** The anchor a window currently opens in (user placement beats the descriptor). */
export function anchorOf(id: string): Anchor | undefined {
  const list = toolWindows.list();
  const i = list.findIndex((x) => x.id === id);
  return i < 0 ? undefined : resolveEntry(list[i], i, useLayout.getState().stripeConfig).anchor;
}

export const useLayout = create<LayoutState>((set, get) => ({
  sizes: { ...DEFAULT_SIZES },
  active: { left: 'explorer', right: null, bottom: null },
  stripeConfig: {},
  sidebar: { version: SIDEBAR_VERSION, pending: false },
  setSize: (anchor, size) => set((s) => ({ sizes: { ...s.sizes, [anchor]: Math.round(size) } })),
  showToolWindow: (id) => {
    const a = anchorOf(id);
    if (a) set((s) => ({ active: { ...s.active, [a]: id } }));
  },
  hideToolWindow: (id) => {
    const a = anchorOf(id);
    if (a && get().active[a] === id) set((s) => ({ active: { ...s.active, [a]: null } }));
  },
  toggleToolWindow: (id) => {
    const a = anchorOf(id);
    if (!a) return;
    if (get().active[a] === id) get().hideToolWindow(id);
    else get().showToolWindow(id);
  },
  hideAll: () => set({ active: { left: null, right: null, bottom: null } }),
  setStripeVisible: (id, visible) => set((s) => ({ stripeConfig: setVisibleIn(toolWindows.list(), s.stripeConfig, id, visible) })),
  setStripeVisibleSet: (ids) => set((s) => ({ stripeConfig: setVisibleSet(toolWindows.list(), s.stripeConfig, ids) })),
  placeToolWindow: (id, target) => {
    const from = anchorOf(id);
    set((s) => {
      const stripeConfig = moveInConfig(toolWindows.list(), s.stripeConfig, id, target);
      if (!from || from === target.anchor || s.active[from] !== id) return { stripeConfig };
      // an open window follows its icon: it closes on the old side and opens on the new one
      return { stripeConfig, active: { ...s.active, [from]: null, [target.anchor]: id } };
    });
  },
  stepToolWindow: (id, dir, isShown) => set((s) => ({ stripeConfig: stepInConfig(toolWindows.list(), s.stripeConfig, id, dir, isShown) })),
  resetSidebar: () => set({ stripeConfig: {} }),
  finishMigration: (ids) => set((s) => ({
    stripeConfig: ids ? setVisibleSet(toolWindows.list(), s.stripeConfig, ids) : s.stripeConfig,
    sidebar: { version: SIDEBAR_VERSION, pending: false },
  })),
}));

type Saved = Pick<LayoutState, 'sizes' | 'active'> & SavedSidebarLayout;

export function hydrateLayout(): Promise<void> {
  return persistStore<LayoutState, Saved>(
    useLayout,
    'layout',
    (s) => ({ sizes: s.sizes, active: s.active, stripeConfig: s.stripeConfig, sidebar: { version: s.sidebar.version } }),
    (saved, cur) => {
      const m = migrateSidebar(saved, toolWindows.list());
      return {
        sizes: { ...cur.sizes, ...saved.sizes },
        active: { ...cur.active, ...saved.active },
        stripeConfig: m.config,
        sidebar: { version: m.version, pending: m.pending },
      };
    },
  );
}

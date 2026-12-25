import { create } from 'zustand';
import { toolWindows, type Anchor } from '@/shell/toolWindows';
import {
  SIDEBAR_VERSION, migrateSidebar, moveInConfig, resolveEntry, setVisibleIn, setVisibleSet, stepInConfig,
  type MoveTarget, type SavedSidebarLayout, type StripeConfig,
} from './sidebar';
import { persistStore } from './persist';

export const DEFAULT_SIZES: Record<Anchor, number> = { left: 280, right: 300, bottom: 260 };

export interface FloatSize { width: number; height: number }
export const DEFAULT_FLOAT_SIZE: FloatSize = { width: 820, height: 480 };

export interface LayoutState {
  sizes: Record<Anchor, number>;
  /** The visible tool window per anchor (one at a time, like Rider's default "Dock Pinned" mode). */
  active: Record<Anchor, string | null>;
  /** Per tool window: icon shown?, anchor, stripe group, order. Missing ids use the descriptor defaults (hidden unless `defaultVisible`). */
  stripeConfig: StripeConfig;
  /** `version` < SIDEBAR_VERSION after an upgrade → the “Customize your sidebar” dialog is pending (nothing was removed). */
  sidebar: { version: number; pending: boolean };
  /** Tool windows in View Mode ▸ Float (they open in their own native window), with their last window size. */
  floating: Record<string, FloatSize>;
  /** Floating windows currently open. The value grows on every "show" so an open window is brought to the front. */
  floatOpen: Record<string, number>;
  setFloating(id: string, float: boolean): void;
  setFloatSize(id: string, size: FloatSize): void;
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
  floating: {},
  floatOpen: {},
  setFloating: (id, float) => {
    const a = anchorOf(id);
    if (!a) return;
    set((s) => {
      const floating = { ...s.floating };
      const floatOpen = { ...s.floatOpen };
      if (float) {
        floating[id] ??= { ...DEFAULT_FLOAT_SIZE };
        floatOpen[id] = (floatOpen[id] ?? 0) + 1;
        return { floating, floatOpen, active: s.active[a] === id ? { ...s.active, [a]: null } : s.active };
      }
      delete floating[id];
      delete floatOpen[id];
      return { floating, floatOpen, active: { ...s.active, [a]: id } };
    });
  },
  setFloatSize: (id, size) => set((s) => (s.floating[id] ? { floating: { ...s.floating, [id]: size } } : s)),
  setSize: (anchor, size) => set((s) => ({ sizes: { ...s.sizes, [anchor]: Math.round(size) } })),
  showToolWindow: (id) => {
    const a = anchorOf(id);
    if (!a) return;
    if (get().floating[id]) set((s) => ({ floatOpen: { ...s.floatOpen, [id]: (s.floatOpen[id] ?? 0) + 1 } }));
    else set((s) => ({ active: { ...s.active, [a]: id } }));
  },
  hideToolWindow: (id) => {
    if (get().floatOpen[id]) {
      set((s) => {
        const floatOpen = { ...s.floatOpen };
        delete floatOpen[id];
        return { floatOpen };
      });
      return;
    }
    const a = anchorOf(id);
    if (a && get().active[a] === id) set((s) => ({ active: { ...s.active, [a]: null } }));
  },
  toggleToolWindow: (id) => {
    const a = anchorOf(id);
    if (!a) return;
    if (get().floatOpen[id] || get().active[a] === id) get().hideToolWindow(id);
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

type Saved = Pick<LayoutState, 'sizes' | 'active' | 'floating'> & SavedSidebarLayout;

export function hydrateLayout(): Promise<void> {
  return persistStore<LayoutState, Saved>(
    useLayout,
    'layout',
    (s) => ({ sizes: s.sizes, active: s.active, floating: s.floating, stripeConfig: s.stripeConfig, sidebar: { version: s.sidebar.version } }),
    (saved, cur) => {
      const m = migrateSidebar(saved, toolWindows.list());
      return {
        sizes: { ...cur.sizes, ...saved.sizes },
        active: { ...cur.active, ...saved.active },
        floating: { ...saved.floating },
        stripeConfig: m.config,
        sidebar: { version: m.version, pending: m.pending },
      };
    },
  );
}

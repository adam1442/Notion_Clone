import { create } from 'zustand';
import { toolWindows, type Anchor } from '@/shell/toolWindows';
import { persistStore } from './persist';

export const DEFAULT_SIZES: Record<Anchor, number> = { left: 280, right: 300, bottom: 260 };

export interface LayoutState {
  sizes: Record<Anchor, number>;
  /** The visible tool window per anchor (one at a time, like Rider's default "Dock Pinned" mode). */
  active: Record<Anchor, string | null>;
  /** Stripe button order, key `${side}:${group}`. Ids missing here keep registration order. */
  stripeOrder: Record<string, string[]>;
  setSize(anchor: Anchor, size: number): void;
  toggleToolWindow(id: string): void;
  showToolWindow(id: string): void;
  hideToolWindow(id: string): void;
  hideAll(): void;
  setStripeOrder(key: string, ids: string[]): void;
}

export const useLayout = create<LayoutState>((set, get) => ({
  sizes: { ...DEFAULT_SIZES },
  active: { left: 'explorer', right: null, bottom: null },
  stripeOrder: {},
  setSize: (anchor, size) => set((s) => ({ sizes: { ...s.sizes, [anchor]: Math.round(size) } })),
  showToolWindow: (id) => {
    const d = toolWindows.get(id);
    if (d) set((s) => ({ active: { ...s.active, [d.anchor]: id } }));
  },
  hideToolWindow: (id) => {
    const d = toolWindows.get(id);
    if (d && get().active[d.anchor] === id) set((s) => ({ active: { ...s.active, [d.anchor]: null } }));
  },
  toggleToolWindow: (id) => {
    const d = toolWindows.get(id);
    if (!d) return;
    if (get().active[d.anchor] === id) get().hideToolWindow(id);
    else get().showToolWindow(id);
  },
  hideAll: () => set({ active: { left: null, right: null, bottom: null } }),
  setStripeOrder: (key, ids) => set((s) => ({ stripeOrder: { ...s.stripeOrder, [key]: ids } })),
}));

type Saved = Pick<LayoutState, 'sizes' | 'active' | 'stripeOrder'>;

export function hydrateLayout(): Promise<void> {
  return persistStore<LayoutState, Saved>(
    useLayout,
    'layout',
    (s) => ({ sizes: s.sizes, active: s.active, stripeOrder: s.stripeOrder }),
    (saved, cur) => ({
      sizes: { ...cur.sizes, ...saved.sizes },
      active: { ...cur.active, ...saved.active },
      stripeOrder: saved.stripeOrder ?? {},
    }),
  );
}

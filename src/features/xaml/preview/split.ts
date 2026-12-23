import { create } from 'zustand';
import { normalizeKey } from '@/platform/path';
import { DEFAULT_LAYOUT, type LayoutMode, type LayoutPrefs, type Orientation } from './viewPrefs';

/**
 * Editor-tab layout of the preview, per file (W4): `Code | Split | Design`, side-by-side or stacked, pane size. Tiny and eager
 * (rendered by every editor group); persisted through the shared `ViewPrefs` (loaded lazily the first time a .xaml tab shows up).
 * `useSplitPreview` keeps its old name/`has()` contract (“is a preview pane open for this file”).
 */
interface LayoutState {
  byKey: Record<string, LayoutPrefs>;
  has(path: string): boolean;
  get(path: string): LayoutPrefs;
  setMode(path: string, mode: LayoutMode): void;
  toggle(path: string): void;
  toggleOrientation(path: string): void;
  setSize(path: string, patch: Partial<Pick<LayoutPrefs, 'width' | 'height'>>): void;
  close(path: string): void;
  move(from: string, to: string): void;
}

const touched = new Set<string>();
const hydrating = new Set<string>();

async function persist(path: string): Promise<void> {
  const { sharedPrefs, loadSharedPrefs } = await import('./prefsShared');
  await loadSharedPrefs();
  const l = useSplitPreview.getState().byKey[normalizeKey(path)];
  if (l) sharedPrefs.setLayout(path, l);
}

export const useSplitPreview = create<LayoutState>((set, get) => {
  const update = (path: string, patch: Partial<LayoutPrefs>): void => {
    const k = normalizeKey(path);
    touched.add(k);
    set((s) => ({ byKey: { ...s.byKey, [k]: { ...(s.byKey[k] ?? DEFAULT_LAYOUT), ...patch } } }));
    void persist(path);
  };
  return {
    byKey: {},
    has: (path) => (get().byKey[normalizeKey(path)]?.mode ?? 'code') !== 'code',
    get: (path) => get().byKey[normalizeKey(path)] ?? DEFAULT_LAYOUT,
    setMode: (path, mode) => update(path, { mode }),
    toggle: (path) => update(path, { mode: get().get(path).mode === 'code' ? 'split' : 'code' }),
    toggleOrientation: (path) => update(path, { orient: (get().get(path).orient === 'side' ? 'stacked' : 'side') as Orientation }),
    setSize: (path, patch) => update(path, patch),
    close: (path) => update(path, { mode: 'code' }),
    move: (from, to) => {
      const a = normalizeKey(from);
      const b = normalizeKey(to);
      set((s) => {
        if (!s.byKey[a] || a === b) return s;
        const next = { ...s.byKey, [b]: s.byKey[a] };
        delete next[a];
        return { byKey: next };
      });
      touched.delete(a);
      touched.add(b);
    },
  };
});

/** Loads the saved layout of a file once (first time its tab is shown). Never overrides a choice the user made in this session. */
export async function hydrateLayout(path: string): Promise<void> {
  const k = normalizeKey(path);
  if (touched.has(k) || hydrating.has(k) || useSplitPreview.getState().byKey[k]) return;
  hydrating.add(k);
  try {
    const { sharedPrefs, loadSharedPrefs } = await import('./prefsShared');
    await loadSharedPrefs();
    const l = sharedPrefs.getLayout(path);
    if (l && !touched.has(k)) useSplitPreview.setState((s) => ({ byKey: { ...s.byKey, [k]: l } }));
  } finally {
    hydrating.delete(k);
  }
}

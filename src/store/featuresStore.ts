import { create } from 'zustand';
import {
  DEFAULT_FEATURES,
  parseFeatures,
  type FeatureFlags,
  type FeatureKey,
} from '@/core/lib/features';

/**
 * Feature toggles live in localStorage (like the glass preferences, ADR-0008): they must be known
 * synchronously on first render to decide which menus exist, and they are device-level UI choices,
 * not workspace data (so they are deliberately not part of exports).
 */
const STORAGE_KEY = 'daftar.features';

function read(): FeatureFlags {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? parseFeatures(JSON.parse(raw)) : DEFAULT_FEATURES;
  } catch {
    return DEFAULT_FEATURES;
  }
}

interface FeaturesState {
  flags: FeatureFlags;
  set: (key: FeatureKey, on: boolean) => void;
}

export const useFeaturesStore = create<FeaturesState>()((set, get) => ({
  flags: read(),
  set: (key, on) => {
    const flags = { ...get().flags, [key]: on };
    set({ flags });
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(flags));
    } catch {
      /* storage unavailable: the choice applies for this session only */
    }
  },
}));

export const useFeature = (key: FeatureKey): boolean => useFeaturesStore((s) => s.flags[key]);

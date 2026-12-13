import { create } from 'zustand';
import {
  parseGlassPreference,
  resolveGlassMode,
  type GlassEnv,
  type GlassMode,
  type GlassPreference,
} from '@/core/lib/glass';

/**
 * Appearance preferences for the glass material. Deliberately NOT part of the synced/exported `Prefs`
 * data model (ADR-0008): what a device can render is a property of the device, so these live in
 * localStorage next to the boot mirror and never travel in a `.daftar.json` export.
 */
export type AmbientLevel = 'on' | 'subtle' | 'off';
export const AMBIENT_LEVELS: readonly AmbientLevel[] = ['on', 'subtle', 'off'];
export const GLASS_STORAGE_KEY = 'daftar.glass.v1';

interface Stored {
  preference: GlassPreference;
  ambient: AmbientLevel;
}

const NEUTRAL_ENV: GlassEnv = {
  forcedColors: false,
  reducedTransparency: false,
  prefersContrastMore: false,
  backdropFilter: false,
  svgBackdropFilter: false,
};

function load(): Stored {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(GLASS_STORAGE_KEY) ?? 'null');
    if (typeof raw === 'object' && raw !== null) {
      const record = raw as Record<string, unknown>;
      const ambient = AMBIENT_LEVELS.find((level) => level === record['ambient']) ?? 'on';
      return { preference: parseGlassPreference(record['preference']), ambient };
    }
  } catch {
    // Unreadable storage: defaults.
  }
  return { preference: 'auto', ambient: 'on' };
}

function save(value: Stored): void {
  try {
    localStorage.setItem(GLASS_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Private mode / quota: the setting still applies for this session.
  }
}

interface GlassState extends Stored {
  env: GlassEnv;
  /** Ceiling set by the runtime performance guard (applies to `auto` only). */
  cap: GlassMode;
  /** The tier actually on screen. */
  mode: GlassMode;
  setPreference: (preference: GlassPreference) => void;
  setAmbient: (ambient: AmbientLevel) => void;
  setEnv: (env: GlassEnv) => void;
  setCap: (cap: GlassMode) => void;
}

export const useGlassStore = create<GlassState>()((set, get) => {
  const initial = load();
  const resolve = (patch: Partial<GlassState>): Partial<GlassState> => {
    const next = { ...get(), ...patch };
    return { ...patch, mode: resolveGlassMode(next.preference, next.env, next.cap) };
  };
  return {
    ...initial,
    env: NEUTRAL_ENV,
    cap: 'full',
    mode: 'off',
    setPreference: (preference) => {
      // Choosing a tier by hand also clears any automatic performance ceiling.
      set(resolve({ preference, cap: 'full' }));
      save({ preference, ambient: get().ambient });
    },
    setAmbient: (ambient) => {
      set({ ambient });
      save({ preference: get().preference, ambient });
    },
    setEnv: (env) => set(resolve({ env })),
    setCap: (cap) => set(resolve({ cap })),
  };
});

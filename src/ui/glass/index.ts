import { useGlassStore, type AmbientLevel } from './glassStore';
import type { GlassMode, GlassPreference } from '@/core/lib/glass';

export { GlassSurface, glassClass } from './GlassSurface';
export type { GlassSurfaceProps } from './GlassSurface';
export { initGlass } from './runtime';
export { useGlassStore, AMBIENT_LEVELS } from './glassStore';
export type { AmbientLevel } from './glassStore';

export interface GlassModeValue {
  /** The tier actually in effect (after auto-resolution, platform limits and the perf guard). */
  mode: GlassMode;
  preference: GlassPreference;
  ambient: AmbientLevel;
  setPreference: (preference: GlassPreference) => void;
  setAmbient: (ambient: AmbientLevel) => void;
}

/** Tier resolver hook: components rarely need it (CSS keys off `html[data-glass]`), settings and the gallery do. */
export function useGlassMode(): GlassModeValue {
  const mode = useGlassStore((s) => s.mode);
  const preference = useGlassStore((s) => s.preference);
  const ambient = useGlassStore((s) => s.ambient);
  const setPreference = useGlassStore((s) => s.setPreference);
  const setAmbient = useGlassStore((s) => s.setAmbient);
  return { mode, preference, ambient, setPreference, setAmbient };
}

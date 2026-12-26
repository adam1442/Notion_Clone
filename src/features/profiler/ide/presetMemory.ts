import { normalizeKey } from '@/platform/path';
import { PRESETS, type PresetId } from '../model/presets';

/**
 * "Remembered preset per run configuration": the preset last used to profile a project is offered again next time
 * (Run ▸ Profile, the Run widget, the project context menu). A user-made run configuration may also carry `profilePreset`
 * (additive optional field of RunConfig); localStorage covers the auto-generated configurations, which are not persisted.
 */
const KEY = 'kekenik.profiler.preset:';
const valid = (v: unknown): v is PresetId => typeof v === 'string' && PRESETS.some((p) => p.id === v);

export function rememberedPreset(projectPath: string, store: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): PresetId | undefined {
  try { const v = store?.getItem(KEY + normalizeKey(projectPath)); return valid(v) ? v : undefined; } catch { return undefined; }
}
export function rememberPreset(projectPath: string, preset: PresetId, store: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): void {
  try { store?.setItem(KEY + normalizeKey(projectPath), preset); } catch { /* not remembered */ }
}

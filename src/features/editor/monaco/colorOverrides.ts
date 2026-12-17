import { platform } from '@/app/services';
import { setThemeOverrides, validateOverrides } from './themes';

export const COLOR_OVERRIDES_STORE_KEY = 'editor.colorOverrides';
let loaded = false;

/** Reads the persisted overrides once and applies them to the (not yet re-defined) Monaco themes. */
export async function loadThemeOverrides(): Promise<void> {
  if (loaded) return;
  loaded = true;
  const raw = await platform().store.get<Record<string, unknown>>(COLOR_OVERRIDES_STORE_KEY);
  if (raw && typeof raw === 'object') setThemeOverrides(validateOverrides(raw).valid);
}

/** Validates, persists and live-applies overrides. Returns the ignored keys. */
export async function saveThemeOverrides(raw: Record<string, unknown>): Promise<string[]> {
  const { valid, ignored } = validateOverrides(raw);
  loaded = true;
  await platform().store.set(COLOR_OVERRIDES_STORE_KEY, valid);
  setThemeOverrides(valid);
  return ignored;
}

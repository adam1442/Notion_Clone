import { platform } from '@/app/services';
import { setThemeOverrides, useThemeOverrides, validateOverrides } from './themes';
import { sanitizeScheme, setSchemeOverrides, type SchemeOverrides } from './riderScheme';

export const SCHEME_STORE_KEY = 'editor.semanticScheme';

export const COLOR_OVERRIDES_STORE_KEY = 'editor.colorOverrides';
let loaded = false;

/** Reads the persisted overrides once and applies them to the (not yet re-defined) Monaco themes. */
export async function loadThemeOverrides(): Promise<void> {
  if (loaded) return;
  loaded = true;
  const raw = await platform().store.get<Record<string, unknown>>(COLOR_OVERRIDES_STORE_KEY);
  if (raw && typeof raw === 'object') setThemeOverrides(validateOverrides(raw).valid);
  setSchemeOverrides(sanitizeScheme(await platform().store.get<unknown>(SCHEME_STORE_KEY)));
  useThemeOverrides.setState((st) => ({ version: st.version + 1 }));
}

/** Persists the per-token Rider-style scheme and re-defines the Monaco themes (open editors repaint). */
export async function saveSchemeOverrides(next: SchemeOverrides): Promise<void> {
  const clean = sanitizeScheme(next);
  loaded = true;
  setSchemeOverrides(clean);
  useThemeOverrides.setState((st) => ({ version: st.version + 1 }));
  await platform().store.set(SCHEME_STORE_KEY, clean);
}

/** Validates, persists and live-applies overrides. Returns the ignored keys. */
export async function saveThemeOverrides(raw: Record<string, unknown>): Promise<string[]> {
  const { valid, ignored } = validateOverrides(raw);
  loaded = true;
  await platform().store.set(COLOR_OVERRIDES_STORE_KEY, valid);
  setThemeOverrides(valid);
  return ignored;
}

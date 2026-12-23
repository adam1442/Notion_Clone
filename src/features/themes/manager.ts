import { platformReady } from '@/app/services';
import { createLogger } from '@/core/log';
import { debounce } from '@/core/async';
import { refreshResolvedTheme, useSettings } from '@/state/settings.store';
import { useIconTheme } from '@/ui/icons/iconTheme';
import { resolveThemeId, setActiveTheme, setKnownThemeTypes } from './active';
import { BUILTIN_THEMES, DEFAULT_THEME_ID, parseThemeFile, resolveTheme, type ResolvedTheme, type ThemeFile } from './model';
import { setSchemeDefaults } from '@/features/editor/monaco/riderScheme';
import { writeThemeStyle } from './style';
import { useThemes, type ThemeInfo, type ThemeProblem } from './registry';

const log = createLogger('themes');
const THEME_FILE = 'theme.json';

const enc = new TextEncoder();
const dec = new TextDecoder();
const pretty = (f: ThemeFile): string => `${JSON.stringify(f, null, 2)}\n`;

/** `<data>/themes` (portable: next to the executable). */
export async function themesDir(): Promise<string> {
  const p = await platformReady;
  const info = await p.system.info();
  return `${info.appDataDir.replace(/[\\/]+$/, '')}/themes`;
}

/**
 * First run: when `data/themes` does not exist (or contains no theme folder) it is created and the built-in themes are written to it.
 * `restore` re-writes the built-in themes even when the folder already has themes (Settings ▸ Themes ▸ Restore default themes).
 */
export async function installDefaultThemes(mode: 'first-run' | 'restore' = 'first-run'): Promise<string[]> {
  const p = await platformReady;
  const dir = await themesDir();
  const existed = await p.fs.stat(dir);
  const present = existed ? (await p.fs.readDir(dir)).filter((e) => e.kind === 'dir').map((e) => e.name) : [];
  if (mode === 'first-run' && present.length > 0) return [];
  if (!existed) await p.fs.mkdir(dir, true);
  const written: string[] = [];
  for (const [id, file] of Object.entries(BUILTIN_THEMES)) {
    if (mode === 'first-run' && present.includes(id)) continue;
    await p.fs.mkdir(`${dir}/${id}`, true);
    await p.fs.writeBytes(`${dir}/${id}/${THEME_FILE}`, enc.encode(pretty(file)), { atomic: true });
    written.push(id);
  }
  return written;
}

export async function loadThemes(): Promise<void> {
  const p = await platformReady;
  const dir = await themesDir();
  const themes: ThemeInfo[] = [];
  const problems: ThemeProblem[] = [];
  try {
    for (const e of (await p.fs.readDir(dir)).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.kind !== 'dir') continue;
      try {
        const bytes = await p.fs.readBytes(`${e.path}/${THEME_FILE}`);
        const parsed = parseThemeFile(dec.decode(bytes));
        if ('error' in parsed) { problems.push({ folder: e.name, message: parsed.error }); continue; }
        const f = parsed.file;
        themes.push({ id: e.name, name: f.name || e.name, type: f.type, author: f.author, description: f.description, dir: e.path, file: f });
      } catch (err) {
        problems.push({ folder: e.name, message: err instanceof Error ? err.message : `Cannot read ${THEME_FILE}` });
      }
    }
  } catch (err) {
    log.warn('cannot list the themes folder', err);
  }
  // Built-ins without a folder (e.g. added by an update to an existing install) are listed from memory; a folder with the same id wins.
  for (const [id, f] of Object.entries(BUILTIN_THEMES)) {
    if (themes.some((t) => t.id === id)) continue;
    themes.push({ id, name: f.name || id, type: f.type, author: f.author, description: f.description, dir: null, file: f });
  }
  useThemes.setState({ themes, problems, dir, loaded: true });
  setKnownThemeTypes(themes.map((t) => [t.id, t.type] as [string, 'dark' | 'light']));
}

function pickTheme(id: string): ResolvedTheme {
  const { themes } = useThemes.getState();
  const byId = (x: string): ThemeFile | undefined => themes.find((t) => t.id === x)?.file ?? BUILTIN_THEMES[x];
  const found = byId(id);
  const useId = found ? id : DEFAULT_THEME_ID.dark;
  return resolveTheme(useId, found ?? BUILTIN_THEMES[useId], byId);
}

/** Resolves the theme selected in the settings and applies it everywhere (CSS variables, icons, Monaco). */
export function applyActiveTheme(): void {
  const s = useSettings.getState();
  const theme = pickTheme(resolveThemeId(s.values, s.systemDark));
  writeThemeStyle(theme);
  useIconTheme.setState({ variant: theme.icons.variant, colorMap: theme.icons.colorMap });
  setSchemeDefaults(theme.editor.scheme);
  setActiveTheme(theme);
  refreshResolvedTheme();
}

let started = false;
/** Boot step (after the settings are hydrated): install defaults on first run, load, apply, then keep in sync with the folder + settings. */
export async function startThemes(): Promise<void> {
  if (started) return;
  started = true;
  try {
    await installDefaultThemes();
    await loadThemes();
  } catch (err) {
    log.warn('themes folder unavailable, using the built-in themes', err);
    await loadThemes().catch(() => undefined);
  }
  applyActiveTheme();
  let sig = '';
  const keyOf = (): string => { const s = useSettings.getState(); return `${resolveThemeId(s.values, s.systemDark)}`; };
  sig = keyOf();
  useSettings.subscribe(() => { const k = keyOf(); if (k !== sig) { sig = k; applyActiveTheme(); } });
  try {
    const p = await platformReady;
    const dir = await themesDir();
    const reload = debounce(() => { void loadThemes().then(applyActiveTheme); }, 300);
    await p.fs.watch(dir, () => reload());
  } catch (err) {
    log.warn('cannot watch the themes folder', err);
  }
}

export async function reloadThemes(): Promise<void> {
  await loadThemes();
  applyActiveTheme();
}

export async function restoreDefaultThemes(): Promise<string[]> {
  const written = await installDefaultThemes('restore');
  await reloadThemes();
  return written;
}

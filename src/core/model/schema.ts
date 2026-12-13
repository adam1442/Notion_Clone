import type {
  AccentName,
  CalendarKind,
  Density,
  DigitsKind,
  Language,
  Page,
  Prefs,
  RowOpenMode,
  ThemeMode,
} from './types';

export const LANGUAGES: readonly Language[] = ['fa', 'en'];
export const THEMES: readonly ThemeMode[] = ['light', 'dark', 'system'];
export const CALENDARS: readonly CalendarKind[] = ['jalali', 'gregorian'];
export const DIGITS: readonly DigitsKind[] = ['fa', 'latin'];
export const ACCENTS: readonly AccentName[] = ['indigo', 'blue', 'teal', 'green', 'rose', 'amber'];
export const ROW_OPEN_MODES: readonly RowOpenMode[] = ['peek', 'page'];
export const DENSITIES: readonly Density[] = ['comfortable', 'compact'];

/** Persian-first: the product defaults to Persian, the Jalali calendar and Persian digits. */
export const DEFAULT_PREFS: Prefs = {
  language: 'fa',
  theme: 'system',
  calendar: 'jalali',
  digits: 'fa',
  accent: 'indigo',
  density: 'comfortable',
  rowOpen: 'peek',
};

export const SIDEBAR_MIN = 220;
export const SIDEBAR_MAX = 420;
export const SIDEBAR_DEFAULT = 272;

export function clampSidebarWidth(width: number): number {
  return Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Math.round(width)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function pick<T extends string>(allowed: readonly T[], value: unknown): T | undefined {
  return allowed.find((candidate) => candidate === value);
}

/** Validates untrusted storage input; unknown or invalid fields are dropped, never thrown on. */
export function parsePrefs(value: unknown): Partial<Prefs> {
  if (!isRecord(value)) return {};
  const out: Partial<Prefs> = {};
  const language = pick(LANGUAGES, value['language']);
  const theme = pick(THEMES, value['theme']);
  const calendar = pick(CALENDARS, value['calendar']);
  const digits = pick(DIGITS, value['digits']);
  const accent = pick(ACCENTS, value['accent']);
  const density = pick(DENSITIES, value['density']);
  const rowOpen = pick(ROW_OPEN_MODES, value['rowOpen']);
  if (language) out.language = language;
  if (theme) out.theme = theme;
  if (calendar) out.calendar = calendar;
  if (digits) out.digits = digits;
  if (accent) out.accent = accent;
  if (density) out.density = density;
  if (rowOpen) out.rowOpen = rowOpen;
  return out;
}

export function isPage(value: unknown): value is Page {
  if (!isRecord(value)) return false;
  return (
    typeof value['id'] === 'string' &&
    (value['parentId'] === null || typeof value['parentId'] === 'string') &&
    (value['kind'] === 'page' || value['kind'] === 'database') &&
    typeof value['title'] === 'string' &&
    typeof value['order'] === 'string' &&
    typeof value['isFavorite'] === 'boolean' &&
    (value['archivedAt'] === null || typeof value['archivedAt'] === 'number') &&
    typeof value['createdAt'] === 'number' &&
    typeof value['updatedAt'] === 'number'
  );
}

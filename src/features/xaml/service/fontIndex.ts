/**
 * Installed-font index of the XAML language service (W3). Pure data + string logic, NO imports: it is shared by completion, hover and the
 * `xaml.fontNotInstalled` diagnostic, filled by `preview/fontProvider.ts` from the preview host's `listFonts` answer (or the persisted cache).
 * Until an index is set every lookup answers `unknown`, so nothing is ever reported from a guess.
 */
export interface InstalledFont {
  name: string;
  localizedNames?: string[];
  source: 'system' | 'user' | 'project';
  isMonospace?: boolean | null;
  isSymbol?: boolean | null;
}

export interface FontIndex {
  names: string[];
  byKey: Map<string, InstalledFont>;
  signature?: string;
  /** true when read from the persisted cache and not yet confirmed by a running host. */
  stale?: boolean;
}

/** Composite fonts that WPF always provides (they are not in Fonts.SystemFontFamilies). */
const BUILTIN = ['Global User Interface', 'Global Monospace', 'Global Sans Serif', 'Global Serif'];

/** Case-insensitive, whitespace-collapsing, NFC-normalised key (Persian/Arabic family names compare by code point after NFC). */
export function fontKey(name: string): string {
  return name.trim().replace(/^(['"])(.*)\1$/, '$2').replace(/\s+/g, ' ').normalize('NFC').toLowerCase();
}

export function buildFontIndex(list: readonly InstalledFont[], signature?: string, stale?: boolean): FontIndex {
  const byKey = new Map<string, InstalledFont>();
  const names: string[] = [];
  for (const f of list) {
    if (!f.name) continue;
    const k = fontKey(f.name);
    if (!byKey.has(k)) {
      byKey.set(k, f);
      names.push(f.name);
    }
    for (const l of f.localizedNames ?? []) {
      const lk = fontKey(l);
      if (lk && !byKey.has(lk)) byKey.set(lk, f);
    }
  }
  for (const b of BUILTIN) {
    const k = fontKey(b);
    if (!byKey.has(k)) {
      byKey.set(k, { name: b, source: 'system' });
      names.push(b);
    }
  }
  names.sort((a, b) => a.localeCompare(b));
  return { names, byKey, signature, stale };
}

let index: FontIndex | null = null;
let loader: (() => void) | null = null;
let kicked = false;

export const setFontIndex = (i: FontIndex | null): void => void (index = i);
export const getFontIndex = (): FontIndex | null => index;
export const fontIndexLoaded = (): boolean => index !== null;

/** The preview feature installs a lazy loader; it is invoked at most once, the first time anyone asks for fonts. */
export function setFontLoader(l: (() => void) | null): void {
  loader = l;
  kicked = false;
}

export function kickFontLoader(): void {
  if (kicked || !loader) return;
  kicked = true;
  try {
    loader();
  } catch {
    /* fonts are optional */
  }
}

export type FontStatus = { state: 'installed'; font: InstalledFont } | { state: 'missing' } | { state: 'unknown' };

export function lookupFont(name: string): FontStatus {
  kickFontLoader();
  if (!index) return { state: 'unknown' };
  const f = index.byKey.get(fontKey(name));
  return f ? { state: 'installed', font: f } : { state: 'missing' };
}

export interface FontPart {
  text: string;
  /** Offsets inside the attribute value (trimmed text only). */
  start: number;
  end: number;
}

/** Splits `Segoe UI, 'Vazirmatn', Tahoma` into trimmed parts with their offsets. */
export function splitFontFamilyList(value: string): FontPart[] {
  const parts: FontPart[] = [];
  let pos = 0;
  for (const raw of value.split(',')) {
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (text) parts.push({ text, start: pos + lead, end: pos + lead + text.length });
    pos += raw.length + 1;
  }
  return parts;
}

/** Only plain family names are checked: never `{Binding}`/resources, `pack://`, `file:`, relative folders or `Folder/#Family` forms. */
export const isCheckableFontPart = (text: string): boolean => text.length > 0 && !/[{}#\\/:]/.test(text);

export interface FontEvaluation {
  part: FontPart;
  status: FontStatus;
}

/** Evaluates every part of a FontFamily value. `null` = the value must not be checked at all (markup extension, no index yet, …). */
export function evaluateFontFamily(value: string): { parts: FontEvaluation[]; effective?: string } | null {
  const v = value.trim();
  if (!v || v.startsWith('{')) return null;
  const parts = splitFontFamilyList(value).map((part) => ({ part, status: isCheckableFontPart(part.text) ? lookupFont(part.text) : ({ state: 'unknown' } as FontStatus) }));
  if (!parts.length) return null;
  const effective = parts.find((p) => p.status.state === 'installed');
  return { parts, effective: effective && effective.status.state === 'installed' ? effective.status.font.name : undefined };
}

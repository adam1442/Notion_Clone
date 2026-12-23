import darkJson from './builtin/islands-dark.json';
import lightJson from './builtin/islands-light.json';
import firouzehJson from './builtin/firouzeh-night.json';
import emberJson from './builtin/ember-forge.json';

/** Theme file format (`data/themes/<folder>/theme.json`). Full reference: docs/THEMES.md. */
export type ThemeType = 'dark' | 'light';

export interface StyleSpec { foreground?: string; fontStyle?: string; bold?: boolean; italic?: boolean; underline?: boolean; strikethrough?: boolean }
export type StyleValue = string | StyleSpec;
export interface TokenRule {
  name?: string;
  /** Monaco token name / prefix (`keyword`, `comment.doc`, `string.escape` …). */
  scope: string | string[];
  settings?: StyleSpec;
  /** Restrict the rule to these language ids (`csharp`, `xaml`, `razor`, `json`, `xml`, `markdown` …). */
  languages?: string[];
}
export interface LanguageBlock { tokenColors?: TokenRule[]; semanticTokenColors?: Record<string, StyleValue> }

export interface ThemeFile {
  id?: string;
  name?: string;
  type: ThemeType;
  /** Id of another theme to inherit from; default: the built-in theme of the same `type`. */
  extends?: string;
  version?: number;
  author?: string;
  description?: string;
  icons?: { variant?: 'auto' | 'light' | 'dark'; colorMap?: Record<string, string> };
  /** CSS custom properties of the application chrome (keys without the leading `--`). */
  ui?: Record<string, string>;
  editor?: {
    base?: 'vs' | 'vs-dark';
    colors?: Record<string, string>;
    palette?: Record<string, string>;
    scheme?: Record<string, string>;
    tokenColors?: TokenRule[];
    semanticTokenColors?: Record<string, StyleValue>;
    languages?: Record<string, LanguageBlock>;
  };
}

export interface ResolvedTheme {
  id: string;
  name: string;
  type: ThemeType;
  author?: string;
  description?: string;
  icons: { variant: 'light' | 'dark'; colorMap: Record<string, string> };
  ui: Record<string, string>;
  editor: {
    base: 'vs' | 'vs-dark';
    colors: Record<string, string>;
    palette: Record<string, string>;
    scheme: Record<string, string>;
    tokenColors: TokenRule[];
    semanticTokenColors: Record<string, StyleValue>;
    languages: Record<string, LanguageBlock>;
  };
}

export const BUILTIN_THEMES: Record<string, ThemeFile> = {
  'islands-dark': darkJson as unknown as ThemeFile,
  'islands-light': lightJson as unknown as ThemeFile,
  'firouzeh-night': firouzehJson as unknown as ThemeFile,
  'ember-forge': emberJson as unknown as ThemeFile,
};
export const DEFAULT_THEME_ID: Record<ThemeType, string> = { dark: 'islands-dark', light: 'islands-light' };

/** Removes line and block comments and trailing commas so theme files can be annotated like VS Code ones. */
export function stripJsonComments(text: string): string {
  let out = '';
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < n && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else if (c === '/' && text[i + 1] === '/') {
      while (i < n && text[i] !== '\n') i++;
    } else if (c === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < n && !(text[i] === '*' && text[i + 1] === '/')) i++;
      i += 2;
    } else { out += c; i++; }
  }
  return out.replace(/,(\s*[}\]])/g, '$1');
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function parseThemeFile(text: string): { file: ThemeFile } | { error: string } {
  let raw: unknown;
  try { raw = JSON.parse(stripJsonComments(text.replace(/^\uFEFF/, ''))); } catch (e) { return { error: `Invalid JSON: ${e instanceof Error ? e.message : String(e)}` }; }
  if (!isObj(raw)) return { error: 'The theme file must contain a JSON object.' };
  if (raw.type !== 'dark' && raw.type !== 'light') return { error: '"type" must be "dark" or "light".' };
  for (const k of ['ui', 'icons', 'editor'] as const) if (raw[k] !== undefined && !isObj(raw[k])) return { error: `"${k}" must be an object.` };
  return { file: raw as unknown as ThemeFile };
}

const strMap = (v: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (isObj(v)) for (const [k, val] of Object.entries(v)) if (typeof val === 'string') out[k] = val;
  return out;
};

/** Merges `file` (child) over its ancestors into a complete theme. Missing parts fall back to the parent / built-in theme. */
export function resolveTheme(id: string, file: ThemeFile, lookup: (id: string) => ThemeFile | undefined, depth = 0): ResolvedTheme {
  const parentFile = depth > 8 ? undefined : file.extends && file.extends !== id ? lookup(file.extends) : BUILTIN_THEMES[DEFAULT_THEME_ID[file.type]];
  const parent = parentFile && parentFile !== file ? resolveTheme(file.extends ?? DEFAULT_THEME_ID[file.type], parentFile, lookup, depth + 1) : undefined;
  const e = isObj(file.editor) ? file.editor : {};
  const pe = parent?.editor;
  const variant = file.icons?.variant && file.icons.variant !== 'auto' ? file.icons.variant : (parent && file.icons === undefined ? parent.icons.variant : file.type);
  const langs: Record<string, LanguageBlock> = { ...(pe?.languages ?? {}) };
  if (isObj(e.languages)) {
    for (const [l, b] of Object.entries(e.languages as Record<string, LanguageBlock>)) {
      if (!isObj(b)) continue;
      const old = langs[l] ?? {};
      langs[l] = { tokenColors: [...(old.tokenColors ?? []), ...(Array.isArray(b.tokenColors) ? b.tokenColors : [])], semanticTokenColors: { ...(old.semanticTokenColors ?? {}), ...(isObj(b.semanticTokenColors) ? (b.semanticTokenColors as Record<string, StyleValue>) : {}) } };
    }
  }
  return {
    id,
    name: typeof file.name === 'string' && file.name ? file.name : id,
    type: file.type,
    author: file.author,
    description: file.description,
    icons: { variant, colorMap: { ...(parent?.icons.colorMap ?? {}), ...strMap(file.icons?.colorMap) } },
    ui: { ...(parent?.ui ?? {}), ...strMap(file.ui) },
    editor: {
      base: e.base === 'vs' || e.base === 'vs-dark' ? e.base : file.type === 'dark' ? 'vs-dark' : 'vs',
      colors: { ...(pe?.colors ?? {}), ...strMap(e.colors) },
      palette: { ...(pe?.palette ?? {}), ...strMap(e.palette) },
      scheme: { ...(pe?.scheme ?? {}), ...strMap(e.scheme) },
      tokenColors: [...(pe?.tokenColors ?? []), ...(Array.isArray(e.tokenColors) ? e.tokenColors : [])],
      semanticTokenColors: { ...(pe?.semanticTokenColors ?? {}), ...(isObj(e.semanticTokenColors) ? e.semanticTokenColors : {}) },
      languages: langs,
    },
  };
}

/** `--name: value` pairs for the theme (unsafe names / values are dropped). */
export function themeCss(t: ResolvedTheme): string {
  const decl: string[] = [`color-scheme: ${t.type}`];
  for (const [k, v] of Object.entries(t.ui)) {
    if (!/^[a-zA-Z0-9_-]+$/.test(k) || /[;{}<>]|\/\*/.test(v)) continue;
    decl.push(`--${k}: ${v}`);
  }
  return `:root {\n  ${decl.join(';\n  ')};\n}\n`;
}

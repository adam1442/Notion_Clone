import type { SearchQuery } from '@/platform/types';

export type FindScope = 'everywhere' | 'project' | 'solution' | 'directory' | 'open' | 'modified';

export interface FindOptions {
  pattern: string;
  replace: string;
  matchCase: boolean;
  words: boolean;
  regex: boolean;
  persian: boolean;
  mask: string;
  scope: FindScope;
  directory: string;
  respectGitignore: boolean;
  maxResults: number;
  maxFileBytes: number;
}

export const DEFAULT_FIND: FindOptions = {
  pattern: '', replace: '', matchCase: false, words: false, regex: false, persian: true, mask: '', scope: 'everywhere', directory: '',
  respectGitignore: true, maxResults: 20_000, maxFileBytes: 2 * 1024 * 1024,
};

/** A pattern that can match across lines: a literal line break (Shift+Enter in the field) or, in regex mode, an `\\n`/`\\r` escape. */
export const isMultiline = (o: Pick<FindOptions, 'pattern' | 'regex'>): boolean => /[\r\n]/.test(o.pattern) || (o.regex && /\\[nr]/.test(o.pattern));

export const escapeRegex = (s: string): string => s.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');

const VARIANTS: Array<[string, string]> = [
  ['ک', 'کك'], ['ك', 'کك'], ['ی', 'یيى'], ['ي', 'یيى'], ['ى', 'یيى'], ['ه', 'هەۀ'], ['ە', 'هەۀ'], ['ۀ', 'هەۀ'], ['ا', 'اأإٱ'], ['أ', 'اأإٱ'], ['إ', 'اأإٱ'], ['ٱ', 'اأإٱ'],
];
const VARIANT_MAP = new Map(VARIANTS);
const digitClass = (d: number): string => `[${d}${String.fromCharCode(0x6f0 + d)}${String.fromCharCode(0x660 + d)}]`;

/** Maps Arabic/Persian letter + digit variants to character classes. In regex mode escapes and `[...]` classes are left untouched. */
export function persianize(source: string, isRegex: boolean): string {
  let out = '';
  const s = source.normalize('NFC');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (isRegex && ch === '\\') {
      out += ch + (s[i + 1] ?? '');
      i++;
      continue;
    }
    if (isRegex && ch === '[') {
      let j = i + 1;
      while (j < s.length && s[j] !== ']') j += s[j] === '\\' ? 2 : 1;
      out += s.slice(i, j + 1);
      i = j;
      continue;
    }
    const v = VARIANT_MAP.get(ch);
    if (v) out += `[${v}]`;
    else if (ch >= '0' && ch <= '9') out += digitClass(ch.charCodeAt(0) - 48);
    else if (ch >= '۰' && ch <= '۹') out += digitClass(ch.charCodeAt(0) - 0x6f0);
    else if (ch >= '٠' && ch <= '٩') out += digitClass(ch.charCodeAt(0) - 0x660);
    else if (ch === '\u200c') out += '\u200c?';
    else out += isRegex ? ch : escapeRegex(ch);
  }
  return out;
}

/** The regex source the app will use (Persian classes applied, words handled with Unicode-aware look-arounds only locally). */
export function regexSource(o: FindOptions): string {
  const multi = isMultiline(o);
  const pattern = multi ? normalizeMultilinePattern(o.pattern, o.regex) : o.pattern;
  return o.persian ? persianize(pattern, o.regex) : o.regex ? pattern : escapeRegex(pattern);
}

/** Whole-text matching sees `\n` only (CRLF is folded before matching), so `\r\n` / CR in the pattern become `\n`. */
export function normalizeMultilinePattern(pattern: string, isRegex: boolean): string {
  return isRegex ? pattern.replace(/\\r\\n/g, '\\n') : pattern.replace(/\r\n?/g, '\n');
}

export function buildRegex(o: FindOptions, sticky = false): RegExp | { error: string } {
  try {
    let src = regexSource(o);
    if (o.words) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`;
    return new RegExp(src, `${sticky ? 'y' : 'g'}u${o.matchCase ? '' : 'i'}${isMultiline(o) ? 'm' : ''}`);
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

export function parseMask(mask: string): { include: string[]; exclude: string[] } {
  const include: string[] = [];
  const exclude: string[] = [];
  for (const raw of mask.split(/[,;]/)) {
    const t = raw.trim();
    if (!t) continue;
    const neg = t.startsWith('!');
    const p = neg ? t.slice(1) : t;
    const g = p.includes('/') || p.startsWith('**') ? p : `**/${p}`;
    (neg ? exclude : include).push(g);
  }
  return { include, exclude };
}

/** Platform query. Persian variants / regex are folded into a regex pattern (character classes only, so it is valid for the Rust `regex` crate too). */
export function toSearchQuery(o: FindOptions, root: string, maxResults = o.maxResults): SearchQuery {
  const { include, exclude } = parseMask(o.mask);
  const needRegex = o.regex || o.persian;
  return {
    root: o.scope === 'directory' && o.directory ? o.directory : root,
    pattern: needRegex ? regexSource(o) : o.pattern,
    isRegex: needRegex,
    caseSensitive: o.matchCase,
    wholeWord: o.words,
    include: include.length ? include : undefined,
    exclude: exclude.length ? exclude : undefined,
    respectGitignore: o.respectGitignore,
    maxResults,
    maxFileSize: o.maxFileBytes,
    ...(isMultiline(o) ? { multiline: true } : {}),
  };
}

/** Trims a long line around the match (bounded memory per row): returns text and the match offset inside it. */
export function trimPreview(line: string, column: number, length: number, max = 300): { text: string; start: number; len: number } {
  const col0 = Math.max(0, column - 1);
  const lead = line.length - line.trimStart().length;
  if (line.length <= max) {
    const cut = Math.min(lead, col0);
    return { text: line.slice(cut), start: col0 - cut, len: length };
  }
  const from = Math.max(0, col0 - 80);
  const to = Math.min(line.length, from + max);
  const prefix = from > 0 ? '…' : '';
  const text = prefix + line.slice(from, to) + (to < line.length ? '…' : '');
  return { text, start: col0 - from + prefix.length, len: Math.min(length, text.length - (col0 - from + prefix.length)) };
}

/** JS-style replacement template: `$1`, `$&`, `$<name>`, `$$`. */
export function expandTemplate(tpl: string, m: RegExpExecArray): string {
  return tpl.replace(/\$(\$|&|\d{1,2}|<[^>]+>)/g, (all, g: string) => {
    if (g === '$') return '$';
    if (g === '&') return m[0];
    if (g[0] === '<') return m.groups?.[g.slice(1, -1)] ?? '';
    const n = Number(g);
    return n < m.length ? (m[n] ?? '') : all;
  });
}

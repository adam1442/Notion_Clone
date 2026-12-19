/**
 * Pure content rules for menu labels (no imports, so scripts can load it): Title Case, “…” only as a single ellipsis
 * character, no trailing punctuation, short. Used by `menuLint.ts` (dev-time, on every open) and `scripts/menu-lint-scan.ts`.
 * Hint text is exempt: words inside (parentheses) and everything after “ — ” / “ · ” may stay lowercase.
 */
const SMALL = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'of', 'on', 'or', 'the', 'to', 'vs', 'via', 'with', 'per', 'than', 'off', 'up']);
const MAX_LABEL = 48;

/** `&` before a letter marks a mnemonic; `& ` and `&&` are literal ampersands. */
const stripMnemonic = (s: string): string => s.replace(/&&/g, '\u0000').replace(/&(?=[^\s&])/g, '').replace(/\u0000/g, '&');

interface Word {
  text: string;
  index: number;
  /** inside (…) or after a dash/dot separator: explanatory text */
  hint: boolean;
}

function words(label: string): Word[] {
  const out: Word[] = [];
  let depth = 0;
  let afterSep = false;
  label.replace(/…$/, '').split(' ').forEach((w, index) => {
    if (w === '—' || w === '·' || w === '–') afterSep = true;
    const hint = depth > 0 || afterSep || w.startsWith('(');
    out.push({ text: w, index, hint });
    depth += (w.match(/\(/g)?.length ?? 0) - (w.match(/\)/g)?.length ?? 0);
    if (depth < 0) depth = 0;
  });
  return out;
}

const mustCapitalise = (w: Word): boolean => {
  if (w.hint) return false;
  const t = w.text.replace(/^&(?=[a-z])/, '');
  if (/^['"“‘`(\[<{$%]/.test(t)) return false; // quoted / dynamic part (file names, branch names)
  const core = t.replace(/[)'"”’\]>}:,?]+$/g, '');
  if (!/^[a-z]/.test(core) || /[A-Z0-9._/\\@:]/.test(core)) return false; // not a plain lowercase word
  return !(w.index > 0 && SMALL.has(core));
};

export function checkLabel(raw: string): string[] {
  const label = stripMnemonic(raw);
  const msgs: string[] = [];
  if (label.length === 0) return msgs;
  if (/\.\.\./.test(label)) msgs.push('use the single character “…”, not “...”');
  if (/[.:;,!]$/.test(label)) msgs.push('trailing punctuation');
  if (/^\s|\s$|\s{2,}/.test(label)) msgs.push('stray whitespace');
  if (label.length > MAX_LABEL) msgs.push(`longer than ${MAX_LABEL} characters`);
  for (const w of words(label)) if (mustCapitalise(w)) msgs.push(`“${w.text}” should start with a capital letter`);
  return msgs;
}

/** Auto-fix for `checkLabel` findings (used by `scripts/menu-lint-scan.ts` with MENU_SCAN_FIX=1). */
export function fixLabel(raw: string): string {
  let s = raw.replace(/\.\.\./g, '…').replace(/([^…])[.:;,!]+$/, '$1').replace(/\s{2,}/g, ' ').trim();
  const ws = words(s);
  s = ws.map((w) => (mustCapitalise(w) ? w.text.replace(/^(&?)([a-z])/, (_m, a: string, b: string) => a + b.toUpperCase()) : w.text)).join(' ') + (s.endsWith('…') ? '…' : '');
  return s;
}

/** True when a shortcut string uses the canonical `Ctrl+Shift+F` form (or a chord of those, or free text). */
export const isCanonicalShortcut = (s: string): boolean => /^((Ctrl|Alt|Shift|Win|Cmd)\+)*[^\s+]+( .+)?$/.test(s) || /\s/.test(s);

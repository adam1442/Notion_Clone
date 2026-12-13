import type { FType, FormulaDiagnostic } from '@/core/formula/types';
import type { MessageKey, Translator } from '@/i18n';

/** Localised, human-readable text of a diagnostic. Missing params get neutral defaults. */
export function formulaMessage(t: Translator, d: FormulaDiagnostic): string {
  const params: Record<string, string | number> = { a: '', b: '', ...d.params };
  const type = (v: string | number | undefined): string => (typeof v === 'string' ? typeLabel(t, v) : '');
  if (d.code === 'argType') params['got'] = type(d.params['got']);
  return t(`formula.err.${d.code}` as MessageKey, params);
}

/** `list<number>` style names, localised. Accepts a static type or its printed name. */
export function typeLabel(t: Translator, type: FType | string): string {
  if (typeof type === 'object') return `${t('formula.type.list')}<${typeLabel(t, type.list)}>`;
  const listMatch = /^list<(.*)>$/.exec(type);
  if (listMatch) return `${t('formula.type.list')}<${typeLabel(t, listMatch[1] ?? 'any')}>`;
  const known = ['number', 'string', 'boolean', 'date', 'null', 'any'];
  return known.includes(type) ? t(`formula.type.${type}` as MessageKey) : type;
}

/** Persian/Arabic-Indic digits typed outside string literals become ASCII (the language is ASCII-only). */
export function normalizeFormulaDigits(text: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charAt(i);
    if (quote) {
      out += ch;
      if (ch === '\\') {
        out += text.charAt(i + 1);
        i += 1;
      } else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    const code = ch.charCodeAt(0);
    if (code >= 0x06f0 && code <= 0x06f9) out += String(code - 0x06f0);
    else if (code >= 0x0660 && code <= 0x0669) out += String(code - 0x0660);
    else if (ch === '٫') out += '.';
    else if (ch === '،') out += ',';
    else out += ch;
  }
  return out;
}

export interface Suggestions {
  kind: 'function' | 'property';
  from: number;
  to: number;
  items: string[];
  /** Quote that opened a property name (so we can close it). */
  quote?: string;
}

/** Autocomplete context at the caret: a property name inside prop("…") or a function-name prefix. */
export function suggestionsAt(
  text: string,
  caret: number,
  propertyNames: readonly string[],
  functionNames: readonly string[],
  normalize: (s: string) => string,
): Suggestions | null {
  const before = text.slice(0, caret);
  const inProp = /prop\(\s*(["'])((?:[^"'\\]|\\.)*)$/u.exec(before);
  if (inProp) {
    const prefix = inProp[2] ?? '';
    const needle = normalize(prefix);
    const items = propertyNames.filter((n) => normalize(n).includes(needle));
    return { kind: 'property', from: caret - prefix.length, to: caret, items, quote: inProp[1] ?? '"' };
  }
  const word = /(?<![\p{N}.])[\p{L}_][\p{L}\p{N}_]*$/u.exec(before);
  if (!word) return null;
  const prefix = word[0].toLowerCase();
  if (text.charAt(caret) === '(' && functionNames.includes(word[0])) return null;
  const starts = functionNames.filter((n) => n.toLowerCase().startsWith(prefix));
  const contains = functionNames.filter(
    (n) => !n.toLowerCase().startsWith(prefix) && n.toLowerCase().includes(prefix),
  );
  const items = [...starts, ...contains].filter((n) => n !== word[0] || text.charAt(caret) !== '(');
  return items.length === 0 ? null : { kind: 'function', from: caret - word[0].length, to: caret, items };
}

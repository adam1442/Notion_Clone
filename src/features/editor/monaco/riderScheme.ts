import type * as Monaco from 'monaco-editor';

/**
 * Rider-style editor color scheme (Settings ▸ Editor ▸ Color Scheme). Defaults for the dark scheme are the exact values of
 * JetBrains Rider's C# semantic highlighting ("C# JetBrains Rider Dark"); light/Darcula values follow the same hue mapping.
 * Every entry covers the normalized semantic token types (Roslyn / XAML language service) AND the lexical Monarch tokens
 * that paint the text before semantic tokens arrive, so C# and XAML share one set of colors.
 *
 * Monaco sorts theme rules by token name and applies same-token rules in order, so these rules (appended last) win over
 * the generic palette rules in `themes.ts`.
 */
type Rule = Monaco.editor.ITokenThemeRule;
export type SchemeKind = 'dark' | 'light' | 'darcula';
export const SCHEME_KINDS: readonly SchemeKind[] = ['dark', 'light', 'darcula'];
export interface StyleOverride { fg?: string; bold?: boolean; italic?: boolean; underline?: boolean }
export type SchemeOverrides = Partial<Record<SchemeKind, Record<string, StyleOverride>>>;

export interface Look { fg: string; bold: boolean; italic: boolean; underline: boolean }
type ItalicMod = 'static' | 'readonly' | 'abstract';
export interface SchemeEntry {
  id: string;
  label: string;
  group: string;
  semantic: readonly string[];
  lexical: readonly string[];
  /** Per scheme kind (dark, light, darcula): `RRGGBB` plus optional `/i` (italic) or `/b` (bold). */
  colors: readonly [string, string, string];
  /** Modifiers that are drawn in italic (Rider: static, readonly, abstract). */
  italicMods: readonly ItalicMod[];
}

const e = (id: string, label: string, group: string, semantic: string[], lexical: string[], colors: [string, string, string], mods = ''): SchemeEntry => ({
  id, label, group, semantic, lexical, colors,
  italicMods: [...(mods.includes('s') ? (['static'] as ItalicMod[]) : []), ...(mods.includes('r') ? (['readonly'] as ItalicMod[]) : []), ...(mods.includes('a') ? (['abstract'] as ItalicMod[]) : [])],
});

export const SCHEME_ENTRIES: readonly SchemeEntry[] = [
  e('namespace', 'Namespace', 'Types', ['namespace'], ['namespace'], ['C191FF', '7B4FD0', 'A9B7C6']),
  e('class', 'Class / record', 'Types', ['class', 'record'], ['type.identifier', 'type'], ['C191FF', '7B4FD0', 'A9B7C6'], 'sa'),
  e('struct', 'Struct', 'Types', ['struct'], [], ['C9A26D', '9A6B1E', 'A9B7C6']),
  e('interface', 'Interface', 'Types', ['interface'], ['type.interface'], ['DBB93D/i', '8F7A00/i', 'A9B7C6/i']),
  e('enum', 'Enum', 'Types', ['enum'], [], ['C9A26D', '9A6B1E', 'A9B7C6']),
  e('delegate', 'Delegate', 'Types', ['delegate'], [], ['85C46C', '3A8A25', 'A9B7C6']),
  e('typeParameter', 'Type parameter', 'Types', ['typeParameter'], ['type.parameter'], ['6C95EB/i', '2F5BC9/i', '20999D/i']),
  e('method', 'Method / function', 'Members', ['method', 'function'], ['method'], ['39CC8F', '0E8A5B', 'FFC66D'], 'sa'),
  e('extensionMethod', 'Extension method', 'Members', ['extensionMethod'], [], ['39CC8F', '0E8A5B', 'FFC66D'], 'sa'),
  e('property', 'Property', 'Members', ['property'], ['variable.property'], ['83D6DE', '1B7F8C', '9876AA'], 'sa'),
  e('field', 'Field', 'Members', ['field'], [], ['83D6DE', '1B7F8C', '9876AA'], 'sr'),
  e('enumMember', 'Enum member', 'Members', ['enumMember'], [], ['C191FF', '7B4FD0', '9876AA']),
  e('constant', 'Constant', 'Members', ['constant'], [], ['ED94C0', 'C23F85', '9876AA']),
  e('event', 'Event', 'Members', ['event'], [], ['C9A26D', '9A6B1E', '9876AA']),
  e('label', 'Label', 'Members', ['label'], [], ['39CC8F', '0E8A5B', 'FFC66D']),
  e('parameter', 'Parameter', 'Variables', ['parameter'], [], ['BDBDBD', '4A4A4A', 'A9B7C6']),
  e('local', 'Local variable', 'Variables', ['variable', 'local'], ['identifier'], ['BDBDBD', '4A4A4A', 'A9B7C6'], 'sr'),
  e('keyword', 'Keyword', 'Language', ['keyword', 'controlKeyword'], ['keyword', 'keyword.control', 'keyword.type', 'keyword.query', 'keyword.razor', 'predefined', 'metatag'], ['6C95EB', '0033B3', 'CC7832']),
  e('operator', 'Operator', 'Language', ['operator', 'overloadedOperator'], ['operator'], ['BDBDBD', '4A4A4A', 'A9B7C6']),
  e('punctuation', 'Punctuation (braces, dots, commas)', 'Language', [], ['delimiter'], ['BDBDBD', '4A4A4A', 'A9B7C6']),
  e('string', 'String', 'Language', ['string'], ['string', 'string.format'], ['C9A26D', '067D17', '6A8759']),
  e('escape', 'Escape sequence / regex escape', 'Language', ['stringEscape', 'regexEscape', 'regexCharacterClass', 'regexAnchor', 'regexQuantifier', 'regexAlternation'], ['string.escape'], ['6C95EB', '0037A6', 'CC7832']),
  e('regex', 'Regular expression', 'Language', ['regexText', 'regexGrouping'], [], ['6C95EB', '0037A6', '6A8759']),
  e('number', 'Number', 'Language', ['number'], ['number', 'number.guid', 'number.hex'], ['E371AA', '1750EB', '6897BB']),
  e('attribute', 'Attribute', 'Language', [], ['attribute', 'attribute.bracket'], ['85C46C', '3A8A25', 'BBB529']),
  e('preprocessor', 'Preprocessor directive', 'Language', ['preprocessor'], ['preprocessor', 'preprocessor.text'], ['6C95EB', '9E880D', 'BBB529']),
  e('excluded', 'Inactive code (#if)', 'Language', ['excludedCode'], [], ['858585/i', 'A8ADBD/i', '5A5D63/i']),
  e('comment', 'Comment', 'Comments', ['comment', 'regexComment'], ['comment'], ['606060/i', '8C8C8C/i', '808080/i']),
  e('docComment', 'Doc comment text', 'Comments', ['xmlDocComment'], ['comment.doc'], ['606060/i', '8C8C8C/i', '808080/i']),
  e('docTag', 'Doc comment tag / attribute', 'Comments', ['xmlDocTag', 'xmlDocAttribute', 'xmlDocString'], ['comment.doc.tag', 'comment.doc.attribute', 'comment.doc.string'], ['606060/i', '8C8C8C/i', '808080/i']),
  e('xamlTag', 'XAML tag / element', 'XAML', [], ['tag', 'type.markup'], ['C191FF', '7B4FD0', 'E8BF6A']),
  e('xamlPrefix', 'XAML namespace prefix', 'XAML', ['xamlPrefix'], ['tag.prefix'], ['C191FF', '7B4FD0', 'E8BF6A']),
  e('xamlAttr', 'XAML attribute name', 'XAML', [], ['attribute.name', 'attribute.name.property'], ['83D6DE', '1B7F8C', 'BABABA']),
  e('xamlAttached', 'XAML attached property', 'XAML', ['xamlAttachedProperty'], ['attribute.name.attached'], ['83D6DE', '1B7F8C', 'BABABA']),
  e('xamlDirective', 'XAML directive / xmlns', 'XAML', [], ['attribute.name.directive', 'attribute.name.xmlns'], ['6C95EB', '0033B3', 'BBB529']),
  e('xamlValue', 'XAML attribute value', 'XAML', [], ['attribute.value', 'attribute.value.html'], ['C9A26D', '067D17', 'A5C261']),
  e('xamlMarkupExt', 'XAML markup extension', 'XAML', ['xamlMarkupExtension'], [], ['C191FF', '7B4FD0', 'FFC66D']),
];

const KIND_INDEX: Record<SchemeKind, 0 | 1 | 2> = { dark: 0, light: 1, darcula: 2 };
const HEX6 = /^#?[0-9a-f]{6}$/i;
/** Types that never get static/readonly/abstract styling. */
const PLAIN = new Set(['keyword', 'controlKeyword', 'operator', 'overloadedOperator', 'string', 'stringEscape', 'number', 'comment', 'preprocessor', 'excludedCode']);

let overrides: SchemeOverrides = {};
export const getSchemeOverrides = (): SchemeOverrides => overrides;
export function setSchemeOverrides(next: SchemeOverrides): void {
  overrides = next;
}

/** Drops anything that is not a known entry with a valid color (the store is user-editable). */
export function sanitizeScheme(raw: unknown): SchemeOverrides {
  const out: SchemeOverrides = {};
  if (!raw || typeof raw !== 'object') return out;
  const ids = new Set(SCHEME_ENTRIES.map((x) => x.id));
  for (const kind of SCHEME_KINDS) {
    const src = (raw as Record<string, unknown>)[kind];
    if (!src || typeof src !== 'object') continue;
    const dst: Record<string, StyleOverride> = {};
    for (const [id, v] of Object.entries(src as Record<string, unknown>)) {
      if (!ids.has(id) || !v || typeof v !== 'object') continue;
      const o = v as Record<string, unknown>;
      const s: StyleOverride = {};
      if (typeof o.fg === 'string' && HEX6.test(o.fg)) s.fg = o.fg.replace('#', '').toUpperCase();
      for (const k of ['bold', 'italic', 'underline'] as const) if (typeof o[k] === 'boolean') s[k] = o[k] as boolean;
      if (Object.keys(s).length) dst[id] = s;
    }
    if (Object.keys(dst).length) out[kind] = dst;
  }
  return out;
}

export function defaultLook(entry: SchemeEntry, kind: SchemeKind): Look {
  const [fg, flag] = entry.colors[KIND_INDEX[kind]].split('/');
  return { fg, bold: flag === 'b', italic: flag === 'i', underline: false };
}

/** Effective style of one entry (defaults + the user's override for this scheme kind). */
export function resolveLook(entry: SchemeEntry, kind: SchemeKind, all: SchemeOverrides = overrides): Look {
  const d = defaultLook(entry, kind);
  const o = all[kind]?.[entry.id];
  return { fg: o?.fg ?? d.fg, bold: o?.bold ?? d.bold, italic: o?.italic ?? d.italic, underline: o?.underline ?? d.underline };
}

const styleOf = (l: Look, extraItalic = false): string => [l.bold && 'bold', (l.italic || extraItalic) && 'italic', l.underline && 'underline'].filter(Boolean).join(' ');

/** Theme rules for `defineTheme` (semantic + lexical) for one scheme kind. */
export function schemeRules(kind: SchemeKind, all: SchemeOverrides = overrides): Rule[] {
  const out: Rule[] = [];
  for (const entry of SCHEME_ENTRIES) {
    const look = resolveLook(entry, kind, all);
    const base = { foreground: look.fg, fontStyle: styleOf(look) };
    for (const t of entry.lexical) out.push({ token: t, ...base });
    for (const t of entry.semantic) {
      out.push({ token: t, ...base });
      if (PLAIN.has(t)) continue;
      // Modifier variants are restated: they were created from the generic palette rules and would keep the old style.
      for (const m of ['static', 'readonly', 'abstract'] as const) out.push({ token: `${t}.${m}`, fontStyle: styleOf(look, entry.italicMods.includes(m)) });
    }
  }
  return out;
}

export const hasCustomization = (kind: SchemeKind, all: SchemeOverrides = overrides): boolean => Object.keys(all[kind] ?? {}).length > 0;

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
/** Overrides are stored per theme id (legacy keys `dark` / `light` / `darcula` are migrated by `sanitizeScheme`). */
export type SchemeKind = string;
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
  /** Modifiers that are drawn in italic (Rider: static, readonly, abstract). */
  italicMods: readonly ItalicMod[];
}

const e = (id: string, label: string, group: string, semantic: string[], lexical: string[], mods = ''): SchemeEntry => ({
  id, label, group, semantic, lexical,
  italicMods: [...(mods.includes('s') ? (['static'] as ItalicMod[]) : []), ...(mods.includes('r') ? (['readonly'] as ItalicMod[]) : []), ...(mods.includes('a') ? (['abstract'] as ItalicMod[]) : [])],
});

export const SCHEME_ENTRIES: readonly SchemeEntry[] = [
  e('namespace', 'Namespace', 'Types', ['namespace'], ['namespace']),
  e('class', 'Class / record', 'Types', ['class', 'record'], ['type.identifier', 'type'], 'sa'),
  e('struct', 'Struct', 'Types', ['struct'], []),
  e('interface', 'Interface', 'Types', ['interface'], ['type.interface']),
  e('enum', 'Enum', 'Types', ['enum'], []),
  e('delegate', 'Delegate', 'Types', ['delegate'], []),
  e('typeParameter', 'Type parameter', 'Types', ['typeParameter'], ['type.parameter']),
  e('method', 'Method / function', 'Members', ['method', 'function'], ['method'], 'sa'),
  e('extensionMethod', 'Extension method', 'Members', ['extensionMethod'], [], 'sa'),
  e('property', 'Property', 'Members', ['property'], ['variable.property'], 'sa'),
  e('field', 'Field', 'Members', ['field'], [], 'sr'),
  e('enumMember', 'Enum member', 'Members', ['enumMember'], []),
  e('constant', 'Constant', 'Members', ['constant'], []),
  e('event', 'Event', 'Members', ['event'], []),
  e('label', 'Label', 'Members', ['label'], []),
  e('parameter', 'Parameter', 'Variables', ['parameter'], []),
  e('local', 'Local variable', 'Variables', ['variable', 'local'], ['identifier'], 'sr'),
  e('keyword', 'Keyword', 'Language', ['keyword', 'controlKeyword'], ['keyword', 'keyword.control', 'keyword.type', 'keyword.query', 'keyword.razor', 'predefined', 'metatag']),
  e('operator', 'Operator', 'Language', ['operator', 'overloadedOperator'], ['operator']),
  e('punctuation', 'Punctuation (braces, dots, commas)', 'Language', [], ['delimiter']),
  e('string', 'String', 'Language', ['string'], ['string', 'string.format']),
  e('escape', 'Escape sequence / regex escape', 'Language', ['stringEscape', 'regexEscape', 'regexCharacterClass', 'regexAnchor', 'regexQuantifier', 'regexAlternation'], ['string.escape']),
  e('regex', 'Regular expression', 'Language', ['regexText', 'regexGrouping'], []),
  e('number', 'Number', 'Language', ['number'], ['number', 'number.guid', 'number.hex']),
  e('attribute', 'Attribute', 'Language', [], ['attribute', 'attribute.bracket']),
  e('preprocessor', 'Preprocessor directive', 'Language', ['preprocessor'], ['preprocessor', 'preprocessor.text']),
  e('excluded', 'Inactive code (#if)', 'Language', ['excludedCode'], []),
  e('comment', 'Comment', 'Comments', ['comment', 'regexComment'], ['comment']),
  e('docComment', 'Doc comment text', 'Comments', ['xmlDocComment'], ['comment.doc']),
  e('docTag', 'Doc comment tag / attribute', 'Comments', ['xmlDocTag', 'xmlDocAttribute', 'xmlDocString'], ['comment.doc.tag', 'comment.doc.attribute', 'comment.doc.string']),
  e('xamlTag', 'XAML tag / element', 'XAML', [], ['tag', 'type.markup']),
  e('xamlPrefix', 'XAML namespace prefix', 'XAML', ['xamlPrefix'], ['tag.prefix']),
  e('xamlAttr', 'XAML attribute name', 'XAML', [], ['attribute.name', 'attribute.name.property']),
  e('xamlAttached', 'XAML attached property', 'XAML', ['xamlAttachedProperty'], ['attribute.name.attached']),
  e('xamlDirective', 'XAML directive / xmlns', 'XAML', [], ['attribute.name.directive', 'attribute.name.xmlns']),
  e('xamlValue', 'XAML attribute value', 'XAML', [], ['attribute.value', 'attribute.value.html']),
  e('xamlMarkupExt', 'XAML markup extension', 'XAML', ['xamlMarkupExtension'], []),
];

/** Default `RRGGBB[/i|/b]` per entry id of the ACTIVE theme (`editor.scheme` in theme.json). */
let defaults: Record<string, string> = {};
export const setSchemeDefaults = (map: Record<string, string>): void => { defaults = map; };
const LEGACY_KINDS: Record<string, string> = { dark: 'islands-dark', light: 'islands-light' };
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
  for (const [kindKey, src] of Object.entries(raw as Record<string, unknown>)) {
    const kind = LEGACY_KINDS[kindKey] ?? kindKey;
    if (!src || typeof src !== 'object') continue;
    const dst: Record<string, StyleOverride> = { ...(out[kind] ?? {}) };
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

export function defaultLook(entry: SchemeEntry, _kind?: SchemeKind): Look {
  const [fg, flag] = (defaults[entry.id] ?? 'BDBDBD').split('/');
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

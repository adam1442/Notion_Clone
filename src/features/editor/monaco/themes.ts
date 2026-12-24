import type * as Monaco from 'monaco-editor';
import { diagnosticThemeColors } from '@/features/diagnostics/appearance/themeColors';
import { create } from 'zustand';
import { getActiveTheme } from '@/features/themes/active';
import { themeFileRules } from '@/features/themes/tokenRules';
import type { ResolvedTheme } from '@/features/themes/model';
import { SEMANTIC_TOKEN_TYPES } from './semanticLegend';
import { schemeRules, setSchemeDefaults } from './riderScheme';

type Rule = Monaco.editor.ITokenThemeRule;

interface Palette {
  base: 'vs' | 'vs-dark';
  plain: string; keyword: string; string: string; number: string; comment: string; docTag: string; preproc: string;
  type: string; iface: string; enumT: string; method: string; prop: string; escape: string; tag: string; attrName: string; attrValue: string;
  excluded: string; error: string;
  colors: Record<string, string>;
}

/** Semantic types that never get `static` / `deprecated` styling. */
const PLAIN_SEMANTIC = new Set(['keyword', 'controlKeyword', 'operator', 'overloadedOperator', 'string', 'stringEscape', 'number', 'comment', 'preprocessor', 'excludedCode', 'glslStorageQualifier', 'glslLayoutQualifier', 'glslExtension']);

function r(token: string, foreground?: string, fontStyle?: string): Rule {
  return { token, ...(foreground ? { foreground } : {}), ...(fontStyle ? { fontStyle } : {}) };
}

function rules(p: Palette): Rule[] {
  const semantic: Record<string, string> = {
    namespace: p.plain, class: p.type, struct: p.type, enum: p.enumT, interface: p.iface, typeParameter: p.type, delegate: p.type, record: p.type,
    method: p.method, extensionMethod: p.method, function: p.method, property: p.prop, field: p.prop, event: p.prop, enumMember: p.prop, constant: p.prop,
    parameter: p.plain, variable: p.plain, local: p.plain, label: p.plain, keyword: p.keyword, controlKeyword: p.keyword, operator: p.plain,
    overloadedOperator: p.plain, string: p.string, stringEscape: p.escape, number: p.number, comment: p.comment,
    xmlDocComment: p.comment, xmlDocTag: p.docTag, xmlDocAttribute: p.docTag, xmlDocString: p.docTag,
    regexComment: p.comment, regexCharacterClass: p.escape, regexAnchor: p.escape, regexQuantifier: p.escape, regexGrouping: p.string,
    regexAlternation: p.escape, regexText: p.string, regexEscape: p.escape, preprocessor: p.preproc, excludedCode: p.excluded,
    // XAML (docs/DECISIONS X1-D4): prefix → interface teal, markup extension → method blue, attached property → number cyan
    xamlPrefix: p.iface, xamlMarkupExtension: p.method, xamlAttachedProperty: p.number,
    // GLSL: fallbacks for user themes; the built-in themes set these in `semanticTokenColors`.
    glslBuiltinFunction: p.method, glslBuiltinVariable: p.keyword, glslLayoutQualifier: p.preproc, glslStorageQualifier: p.keyword,
    glslSwizzle: p.plain, glslExtension: p.preproc, macro: p.preproc, glslUniform: p.prop, glslInput: p.type, glslOutput: p.escape,
  };
  const out: Rule[] = [
    r('', p.plain),
    // ---- Monarch (lexical) tokens; the `.cs` / `.razor` postfix is ignored by prefix matching
    r('comment', p.comment), r('comment.doc', p.comment), r('comment.doc.tag', p.docTag), r('comment.doc.attribute', p.docTag),
    r('comment.doc.string', p.docTag), r('keyword', p.keyword), r('keyword.control', p.keyword), r('keyword.type', p.keyword),
    r('keyword.query', p.keyword), r('keyword.razor', p.keyword),
    r('string', p.string), r('string.escape', p.escape), r('string.escape.invalid', p.error), r('string.key', p.prop),
    r('string.format', p.string), r('delimiter.interpolation', p.plain), r('string.interpolation', p.plain),
    r('number', p.number), r('number.guid', p.number),
    r('preprocessor', p.preproc), r('preprocessor.region', p.comment), r('preprocessor.text', p.preproc),
    r('attribute', p.preproc), r('attribute.bracket', p.preproc),
    r('type.identifier', p.type), r('type.interface', p.iface), r('type.parameter', p.type), r('method', p.method),
    r('variable.property', p.prop), r('variable.razor', p.prop), r('identifier', p.plain), r('identifier.member', p.plain), r('namespace', p.plain),
    r('operator', p.plain), r('delimiter', p.plain),
    // ---- markup (xml, razor html, markdown, yaml, ini)
    r('tag', p.tag), r('metatag', p.keyword), r('delimiter.html', p.plain), r('delimiter.xml', p.plain), r('metatag.xml', p.keyword),
    r('attribute.name', p.attrName), r('attribute.value', p.attrValue), r('attribute.value.html', p.attrValue),
    r('strong', undefined, 'bold'), r('emphasis', undefined, 'italic'), r('string.link', p.method), r('variable', p.prop),
    r('type', p.type), r('key', p.prop), r('predefined', p.keyword),
    // ---- xaml (Monarch)
    r('tag.prefix', p.iface), r('type.markup', p.method), r('attribute.name.attached', p.number), r('attribute.name.directive', p.preproc), r('attribute.name.xmlns', p.preproc),
    r('attribute.name.property', p.prop), r('delimiter.markup', p.plain), r('number.hex', p.number), r('metatag.content', p.preproc),
  ];
  // ---- semantic tokens (normalized contract). Modifier order in the legend: deprecated, static, abstract, async, readonly.
  for (const t of SEMANTIC_TOKEN_TYPES) {
    out.push(r(t, semantic[t]));
    if (PLAIN_SEMANTIC.has(t)) continue;
    out.push(r(`${t}.static`, undefined, 'italic'));
    out.push(r(`${t}.deprecated`, undefined, 'strikethrough'));
    out.push(r(`${t}.deprecated.static`, undefined, 'italic strikethrough'));
  }
  return out;
}

/** Palette roles (`editor.palette` in theme.json): the generic syntax colors shared by every language. */
export const PALETTE_KEYS = ['plain', 'keyword', 'string', 'number', 'comment', 'docTag', 'preproc', 'type', 'iface', 'enumT', 'method', 'prop', 'escape', 'tag', 'attrName', 'attrValue', 'excluded', 'error'] as const;

/** Name of the one Monaco theme that always mirrors the active theme file. */
export const THEME_ACTIVE = 'kk-active';

/** User token/color overrides (Settings ▸ Editor ▸ Color Scheme): palette keys (`keyword`, `string`, …) or Monaco color ids (`editor.background`). */
export const useThemeOverrides = create<{ map: Record<string, string>; version: number }>(() => ({ map: {}, version: 0 }));
const HEX = /^#?[0-9a-f]{6}([0-9a-f]{2})?$/i;

/** Returns the keys that were ignored (bad value or unknown token). */
export function validateOverrides(map: Record<string, unknown>): { valid: Record<string, string>; ignored: string[] } {
  const valid: Record<string, string> = {};
  const ignored: string[] = [];
  const tokenKeys = new Set<string>(PALETTE_KEYS);
  for (const [k, v] of Object.entries(map)) {
    if (typeof v === 'string' && HEX.test(v) && (k.includes('.') || tokenKeys.has(k))) valid[k] = v.startsWith('#') ? v : `#${v}`;
    else ignored.push(k);
  }
  return { valid, ignored };
}

export function setThemeOverrides(map: Record<string, string>): void {
  useThemeOverrides.setState((s) => ({ map, version: s.version + 1 }));
}

const hex6 = (v: string | undefined, fallback: string): string => (v ? v.replace('#', '').slice(0, 6).toUpperCase() : fallback);

function paletteOf(t: ResolvedTheme): Palette {
  const pal = t.editor.palette;
  const d = (k: string): string => hex6(pal[k], t.type === 'dark' ? 'BDBDBD' : '080808');
  const p = { base: t.editor.base, colors: { ...t.editor.colors } } as Palette;
  const bag = p as unknown as Record<string, string>;
  for (const k of PALETTE_KEYS) bag[k] = d(k);
  return p;
}

function withOverrides(p: Palette): Palette {
  const { map } = useThemeOverrides.getState();
  const next: Palette = { ...p, colors: { ...p.colors } };
  const bag = next as unknown as Record<string, string>;
  for (const [k, v] of Object.entries(map)) {
    if (k.includes('.')) next.colors[k] = v;
    else bag[k] = v.replace('#', '').slice(0, 6);
  }
  return next;
}

/** (Re)defines the single Monaco theme from the active theme file: palette → Rider scheme → theme-file token / semantic rules, plus user overrides. */
export function defineThemes(monaco: typeof Monaco): void {
  const t = getActiveTheme();
  setSchemeDefaults(t.editor.scheme);
  const p = withOverrides(paletteOf(t));
  const base = [...rules(p), ...schemeRules(t.id)];
  monaco.editor.defineTheme(THEME_ACTIVE, { base: p.base, inherit: true, rules: [...base, ...themeFileRules(t, base)], colors: { ...p.colors, ...diagnosticThemeColors() } });
}

export function themeForApp(_theme?: 'dark' | 'light'): string {
  return THEME_ACTIVE;
}

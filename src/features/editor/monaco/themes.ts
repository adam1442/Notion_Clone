import type * as Monaco from 'monaco-editor';
import { diagnosticThemeColors } from '@/features/diagnostics/appearance/themeColors';
import { create } from 'zustand';
import { useSettings } from '@/state/settings.store';
import { SEMANTIC_TOKEN_TYPES } from './semanticLegend';
import { schemeRules, type SchemeKind } from './riderScheme';

type Rule = Monaco.editor.ITokenThemeRule;

interface Palette {
  base: 'vs' | 'vs-dark';
  plain: string; keyword: string; string: string; number: string; comment: string; docTag: string; preproc: string;
  type: string; iface: string; enumT: string; method: string; prop: string; escape: string; tag: string; attrName: string; attrValue: string;
  excluded: string; error: string;
  colors: Record<string, string>;
}

/** Semantic types that never get `static` / `deprecated` styling. */
const PLAIN_SEMANTIC = new Set(['keyword', 'controlKeyword', 'operator', 'overloadedOperator', 'string', 'stringEscape', 'number', 'comment', 'preprocessor', 'excludedCode']);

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

const dark: Palette = {
  base: 'vs-dark', plain: 'BDBDBD', keyword: 'CF8E6D', string: '6AAB73', number: '2AACB8', comment: '7A7E85', docTag: '5F826B', preproc: 'B3AE60',
  type: '2FBAA3', iface: '5FCDB5', enumT: '2FA6BA', method: '56A8F5', prop: 'C77DBB', escape: 'CF8E6D', tag: 'C77DBB', attrName: '6AAB73',
  attrValue: 'D5B778', excluded: '5A5D63', error: 'F75464',
  colors: {
    'editor.background': '#1E1F22', 'editor.foreground': '#BCBEC4',
    'editorLineNumber.foreground': '#4B5059', 'editorLineNumber.activeForeground': '#A1A3AB',
    'editor.lineHighlightBackground': '#26282E', 'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': '#214283', 'editor.inactiveSelectionBackground': '#2F3A55',
    'editor.selectionHighlightBackground': '#3B4A6B66', 'editor.wordHighlightBackground': '#3A4A5A66', 'editor.wordHighlightStrongBackground': '#3B514D99',
    'editor.findMatchBackground': '#5B7A2F99', 'editor.findMatchHighlightBackground': '#3B514D99', 'editor.findRangeHighlightBackground': '#2E436E55',
    'editorCursor.foreground': '#CED0D6', 'editorWhitespace.foreground': '#4B4D52',
    'editorIndentGuide.background1': '#393B40', 'editorIndentGuide.activeBackground1': '#4E5157',
    'editorBracketMatch.background': '#3B514D', 'editorBracketMatch.border': '#00000000',
    'editorBracketHighlight.foreground1': '#D5B778', 'editorBracketHighlight.foreground2': '#C77DBB', 'editorBracketHighlight.foreground3': '#56A8F5',
    'editorBracketHighlight.foreground4': '#6AAB73', 'editorBracketHighlight.foreground5': '#CF8E6D', 'editorBracketHighlight.foreground6': '#2AACB8',
    'editorBracketHighlight.unexpectedBracket.foreground': '#F75464',
    'editorGutter.background': '#1E1F22', 'editorGutter.foldingControlForeground': '#868A91',
    'editorWidget.background': '#2B2D30', 'editorWidget.border': '#393B40', 'editorWidget.foreground': '#DFE1E5',
    'editorSuggestWidget.background': '#2B2D30', 'editorSuggestWidget.border': '#393B40', 'editorSuggestWidget.foreground': '#DFE1E5',
    'editorSuggestWidget.selectedBackground': '#2E436E', 'editorSuggestWidget.highlightForeground': '#56A8F5',
    'editorHoverWidget.background': '#2B2D30', 'editorHoverWidget.border': '#393B40',
    'input.background': '#1E1F22', 'input.border': '#4E5157', 'input.foreground': '#DFE1E5', 'inputOption.activeBorder': '#3574F0',
    'inputOption.activeBackground': '#2E436E', 'inputOption.activeForeground': '#DFE1E5', 'focusBorder': '#3574F0',
    'list.hoverBackground': '#2E3035', 'list.activeSelectionBackground': '#2E436E', 'list.focusBackground': '#2E436E', 'list.highlightForeground': '#56A8F5',
    'scrollbarSlider.background': '#4E515766', 'scrollbarSlider.hoverBackground': '#4E5157AA', 'scrollbarSlider.activeBackground': '#4E5157CC',
    'editorOverviewRuler.border': '#00000000', 'editorError.foreground': '#F75464', 'editorWarning.foreground': '#E1A33D', 'editorInfo.foreground': '#56A8F5',
    'editorStickyScroll.background': '#1E1F22', 'editorStickyScrollHover.background': '#26282E', 'editorRuler.foreground': '#393B40',
    'peekViewEditor.background': '#1E1F22', 'peekViewResult.background': '#2B2D30', 'peekViewTitle.background': '#2B2D30',
  },
};

const light: Palette = {
  base: 'vs', plain: '080808', keyword: '0033B3', string: '067D17', number: '1750EB', comment: '8C8C8C', docTag: '5A8F6A', preproc: '9E880D',
  type: '007E8A', iface: '00627A', enumT: '007E8A', method: '00627A', prop: '871094', escape: '0037A6', tag: '0033B3', attrName: '174AD4',
  attrValue: '067D17', excluded: 'A8ADBD', error: 'DB3B4B',
  colors: {
    'editor.background': '#FFFFFF', 'editor.foreground': '#080808',
    'editorLineNumber.foreground': '#AEB3C2', 'editorLineNumber.activeForeground': '#4B4D52',
    'editor.lineHighlightBackground': '#F5F8FE', 'editor.lineHighlightBorder': '#00000000',
    'editor.selectionBackground': '#A6D2FF', 'editor.inactiveSelectionBackground': '#D4E2FF',
    'editor.selectionHighlightBackground': '#D4E2FF99', 'editor.wordHighlightBackground': '#E6EEF799', 'editor.wordHighlightStrongBackground': '#D4E2FF',
    'editor.findMatchBackground': '#F5C96ACC', 'editor.findMatchHighlightBackground': '#CDE5C799',
    'editorCursor.foreground': '#000000', 'editorWhitespace.foreground': '#D3D5DB',
    'editorIndentGuide.background1': '#E6E7EB', 'editorIndentGuide.activeBackground1': '#C3C6CF',
    'editorBracketMatch.background': '#93D9D9AA', 'editorBracketMatch.border': '#00000000',
    'editorBracketHighlight.foreground1': '#9E880D', 'editorBracketHighlight.foreground2': '#871094', 'editorBracketHighlight.foreground3': '#0033B3',
    'editorBracketHighlight.foreground4': '#067D17', 'editorBracketHighlight.foreground5': '#B3590F', 'editorBracketHighlight.foreground6': '#007E8A',
    'editorGutter.background': '#FFFFFF', 'editorGutter.foldingControlForeground': '#6C707E',
    'editorWidget.background': '#FFFFFF', 'editorWidget.border': '#D3D5DB', 'editorWidget.foreground': '#27282E',
    'editorSuggestWidget.background': '#FFFFFF', 'editorSuggestWidget.border': '#D3D5DB', 'editorSuggestWidget.foreground': '#27282E',
    'editorSuggestWidget.selectedBackground': '#D4E2FF', 'editorSuggestWidget.highlightForeground': '#3574F0',
    'editorHoverWidget.background': '#FFFFFF', 'editorHoverWidget.border': '#D3D5DB',
    'input.background': '#FFFFFF', 'input.border': '#C3C6CF', 'input.foreground': '#27282E', 'inputOption.activeBorder': '#3574F0',
    'inputOption.activeBackground': '#D4E2FF', 'inputOption.activeForeground': '#27282E', 'focusBorder': '#3574F0',
    'list.hoverBackground': '#EBECF0', 'list.activeSelectionBackground': '#D4E2FF', 'list.focusBackground': '#D4E2FF', 'list.highlightForeground': '#3574F0',
    'scrollbarSlider.background': '#C3C6CF88', 'scrollbarSlider.hoverBackground': '#C3C6CFCC', 'scrollbarSlider.activeBackground': '#AEB3C2',
    'editorOverviewRuler.border': '#00000000', 'editorError.foreground': '#DB3B4B', 'editorWarning.foreground': '#C98512', 'editorInfo.foreground': '#3574F0',
    'editorStickyScroll.background': '#FFFFFF', 'editorStickyScrollHover.background': '#F5F8FE', 'editorRuler.foreground': '#E6E7EB',
  },
};

const darcula: Palette = {
  ...dark,
  plain: 'A9B7C6', keyword: 'CC7832', string: '6A8759', number: '6897BB', comment: '808080', docTag: '629755', preproc: 'BBB529', type: 'A9B7C6',
  iface: 'A9B7C6', enumT: 'A9B7C6', method: 'FFC66D', prop: '9876AA', escape: 'CC7832', tag: 'E8BF6A', attrName: 'BABABA', attrValue: 'A5C261',
  colors: {
    ...dark.colors,
    'editor.background': '#2B2B2B', 'editor.foreground': '#A9B7C6', 'editor.lineHighlightBackground': '#323232', 'editor.selectionBackground': '#214283',
    'editorGutter.background': '#313335', 'editorLineNumber.foreground': '#606366', 'editorWidget.background': '#3C3F41', 'editorWidget.border': '#555555',
    'editorSuggestWidget.background': '#3C3F41', 'editorHoverWidget.background': '#3C3F41', 'editorStickyScroll.background': '#2B2B2B',
  },
};

export const THEME_ISLANDS_DARK = 'islands-dark';
export const THEME_ISLANDS_LIGHT = 'islands-light';
export const THEME_DARCULA = 'darcula';

/** User token/color overrides (Settings ▸ Editor ▸ Color Scheme): palette keys (`keyword`, `string`, …) or Monaco color ids (`editor.background`). */
export const useThemeOverrides = create<{ map: Record<string, string>; version: number }>(() => ({ map: {}, version: 0 }));
export const COLOR_SCHEME_KEY = 'editor.colorScheme';
const HEX = /^#?[0-9a-f]{6}([0-9a-f]{2})?$/i;

/** Returns the keys that were ignored (bad value or unknown token). */
export function validateOverrides(map: Record<string, unknown>): { valid: Record<string, string>; ignored: string[] } {
  const valid: Record<string, string> = {};
  const ignored: string[] = [];
  const tokenKeys = new Set(Object.keys(dark).filter((k) => k !== 'base' && k !== 'colors'));
  for (const [k, v] of Object.entries(map)) {
    if (typeof v === 'string' && HEX.test(v) && (k.includes('.') || tokenKeys.has(k))) valid[k] = v.startsWith('#') ? v : `#${v}`;
    else ignored.push(k);
  }
  return { valid, ignored };
}

export function setThemeOverrides(map: Record<string, string>): void {
  useThemeOverrides.setState((s) => ({ map, version: s.version + 1 }));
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

export function defineThemes(monaco: typeof Monaco): void {
  for (const [name, base] of [[THEME_ISLANDS_DARK, dark], [THEME_ISLANDS_LIGHT, light], [THEME_DARCULA, darcula]] as const) {
    const p = withOverrides(base);
    const kind: SchemeKind = name === THEME_ISLANDS_DARK ? 'dark' : name === THEME_ISLANDS_LIGHT ? 'light' : 'darcula';
    // The Rider-style scheme (per-token colors, user editable) goes last so it wins over the generic palette rules.
    monaco.editor.defineTheme(name, { base: p.base, inherit: true, rules: [...rules(p), ...schemeRules(kind)], colors: { ...p.colors, ...diagnosticThemeColors() } });
  }
}

export function themeForApp(theme: 'dark' | 'light'): string {
  if (useSettings.getState().values[COLOR_SCHEME_KEY] === 'darcula') return THEME_DARCULA;
  return theme === 'light' ? THEME_ISLANDS_LIGHT : THEME_ISLANDS_DARK;
}

/** Shared types, defaults and constants of the diagnostics appearance / pipeline feature. No runtime imports (safe everywhere). */

export type CategoryId = 'error' | 'warning' | 'info' | 'hint' | 'unnecessary' | 'deprecated';
export const CATEGORY_IDS: readonly CategoryId[] = ['error', 'warning', 'info', 'hint', 'unnecessary', 'deprecated'];
export const CATEGORY_LABELS: Record<CategoryId, string> = {
  error: 'Error',
  warning: 'Warning',
  info: 'Suggestion (Info)',
  hint: 'Hint',
  unnecessary: 'Unnecessary code',
  deprecated: 'Deprecated',
};

export type SevName = 'error' | 'warning' | 'info' | 'hint';
/** Monaco `MarkerSeverity` numbers (Hint 1, Info 2, Warning 4, Error 8) — kept numeric so this file has no Monaco import. */
export const MSEV: Record<SevName, number> = { hint: 1, info: 2, warning: 4, error: 8 };
export const SEV_NAME_OF: Record<number, SevName> = { 1: 'hint', 2: 'info', 4: 'warning', 8: 'error' };
/** LSP DiagnosticSeverity (1 error … 4 hint) → Monaco severity. See docs/DIAGNOSTICS_APPEARANCE.md for the Roslyn notes. */
export const MSEV_OF_LSP: Record<number, number> = { 1: 8, 2: 4, 3: 2, 4: 1 };
export const TAG_UNNECESSARY = 1;
export const TAG_DEPRECATED = 2;
/**
 * Keeps only LSP/Monaco tags 1 (Unnecessary) and 2 (Deprecated), de-duplicated. Roslyn also sends Visual Studio extension
 * tags as other numbers; treating “anything but 1” as Deprecated struck ordinary errors/warnings through.
 */
export function sanitizeTags(tags: readonly number[] | undefined): (1 | 2)[] {
  const out: (1 | 2)[] = [];
  for (const t of tags ?? []) if ((t === 1 || t === 2) && !out.includes(t)) out.push(t);
  return out;
}

export type Override = 'default' | SevName | 'hidden';
export const OVERRIDE_LABELS: Record<Override, string> = { default: 'Default', error: 'Error', warning: 'Warning', info: 'Suggestion', hint: 'Hint', hidden: 'Hidden' };

export type UnderlineStyle = 'wavy' | 'solid' | 'dotted' | 'dashed' | 'double' | 'none';
export const UNDERLINE_STYLES: readonly UnderlineStyle[] = ['wavy', 'solid', 'dotted', 'dashed', 'double', 'none'];
export type ThemeKind = 'dark' | 'light';
export type HighlightLevel = 'all' | 'errors' | 'syntax';
export const HIGHLIGHT_LABELS: Record<HighlightLevel, string> = { all: 'All problems', errors: 'Errors only', syntax: 'Syntax only (no diagnostics)' };
export type SourceId = 'lsp' | 'xaml' | 'build' | 'git';
export const SOURCE_LABELS: Record<SourceId, string> = { lsp: 'C# language server & analyzers', xaml: 'XAML service', build: 'Build output', git: 'Git conflicts' };
export type InlineMode = 'off' | 'currentLine' | 'allLines';
export type LightbulbMode = 'off' | 'onCode' | 'on';

/** Colors are CSS hex strings (`#rrggbb` or `#rrggbbaa`); `undefined` = “link to theme default”. */
export interface ThemeColors {
  underline?: string;
  strike?: string;
  text?: string;
  background?: string;
  border?: string;
  overview?: string;
}
export const COLOR_KEYS: readonly (keyof ThemeColors)[] = ['underline', 'strike', 'text', 'background', 'border', 'overview'];

export interface CategoryStyle {
  show: boolean;
  underline: UnderlineStyle;
  thickness: number;
  offset: number;
  strike: boolean;
  italic: boolean;
  bold: boolean;
  opacity: number;
  box: boolean;
  gutter: boolean;
  overview: boolean;
  minimap: boolean;
  dark: ThemeColors;
  light: ThemeColors;
}
export type StyleMap = Record<CategoryId, CategoryStyle>;
export type StylePatch = Partial<Omit<CategoryStyle, 'dark' | 'light'>> & { dark?: Partial<Record<keyof ThemeColors, string | undefined>>; light?: Partial<Record<keyof ThemeColors, string | undefined>> };
export type StyleOverrides = Partial<Record<CategoryId, StylePatch>>;

const base = (over: Partial<CategoryStyle>): CategoryStyle => ({
  show: true, underline: 'wavy', thickness: 1, offset: 2, strike: false, italic: false, bold: false, opacity: 1, box: false,
  gutter: false, overview: true, minimap: true, dark: {}, light: {}, ...over,
});

/** Defaults reproduce Monaco's native look exactly (nothing is generated until the owner customizes something). */
export const DEFAULT_STYLES: StyleMap = {
  error: base({}),
  warning: base({}),
  info: base({}),
  hint: base({ underline: 'dotted', overview: false, minimap: false }),
  unnecessary: base({ underline: 'none', opacity: 0.67, overview: false, minimap: false }),
  deprecated: base({ underline: 'none', strike: true, overview: false, minimap: false }),
};

/** Fallback colors (CSS) = the theme tokens Monaco itself uses. */
export const DEFAULT_COLOR_VAR: Record<CategoryId, string> = {
  error: 'var(--vscode-editorError-foreground, #F75464)',
  warning: 'var(--vscode-editorWarning-foreground, #E1A33D)',
  info: 'var(--vscode-editorInfo-foreground, #56A8F5)',
  hint: 'var(--vscode-editorHint-foreground, #9A9DA3)',
  unnecessary: 'var(--vscode-editorUnnecessaryCode-border, #9A9DA3)',
  deprecated: 'var(--vscode-editor-foreground, currentColor)',
};

export interface GroupDef {
  id: string;
  title: string;
  description: string;
  codes: string[];
  prefixes: string[];
}
/** Per-group user rule. `codes` replaces the shipped list when present. */
export interface GroupRule {
  hidden?: boolean;
  severity?: SevName;
  codes?: string[];
}

const range = (prefix: string, from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${from + i}`);

/** Order matters: the first matching group wins (so IDE0051 is “Unused code”, not “Code style”). */
export const DEFAULT_GROUPS: readonly GroupDef[] = [
  {
    id: 'unused', title: 'Unused code', description: 'Unused locals, fields, parameters, usings and unread values.',
    codes: ['CS0168', 'CS0169', 'CS0219', 'CS0414', 'CS8019', 'IDE0051', 'IDE0052', 'IDE0059', 'IDE0060', 'IDE0005'], prefixes: [],
  },
  { id: 'obsolete', title: 'Obsolete usage', description: 'Use of members marked [Obsolete].', codes: ['CS0612', 'CS0618', 'CS0619', 'CS0672'], prefixes: [] },
  {
    id: 'nullable', title: 'Nullable reference warnings', description: 'Nullable-reference-type flow analysis (CS86xx / CS87xx). The list is curated, not exhaustive — edit it freely.',
    codes: [...range('CS', 8600, 8605), 'CS8607', ...range('CS', 8608, 8622), 'CS8624', 'CS8625', 'CS8629', 'CS8631', 'CS8632', 'CS8633', 'CS8634', 'CS8643', 'CS8644', 'CS8645', 'CS8714', 'CS8762', 'CS8764', 'CS8765', 'CS8766', 'CS8767', 'CS8768', 'CS8769', 'CS8770', 'CS8774', 'CS8775', 'CS8776', 'CS8777'], prefixes: [],
  },
  { id: 'style', title: 'Code style', description: 'IDE* code-style analyzers (naming, var, braces, …).', codes: [], prefixes: ['IDE'] },
  { id: 'analyzers', title: 'Analyzers', description: 'CA* code-quality analyzers.', codes: [], prefixes: ['CA'] },
  { id: 'xaml', title: 'XAML hints', description: 'Diagnostics produced by the built-in XAML service (xaml.*).', codes: [], prefixes: ['xaml'] },
  { id: 'build', title: 'Build warnings', description: 'MSBuild, .NET SDK and NuGet messages.', codes: [], prefixes: ['MSB', 'NETSDK', 'NU'] },
];

export interface Masters {
  squiggles: boolean;
  showUnused: boolean;
  showDeprecated: boolean;
  lightbulb: LightbulbMode;
  hoverDelay: number;
  hoverSticky: boolean;
  quickSuggestions: boolean;
  parameterHints: boolean;
}
export interface InlineCfg { mode: InlineMode; minSeverity: SevName; maxLength: number; opacity: number }

export const SETTING_KEYS = {
  squiggles: 'diagnostics.display.squiggles',
  showUnused: 'diagnostics.display.showUnused',
  showDeprecated: 'diagnostics.display.showDeprecated',
  lightbulb: 'diagnostics.display.lightbulb',
  hoverDelay: 'diagnostics.display.hoverDelay',
  hoverSticky: 'diagnostics.display.hoverSticky',
  quickSuggestions: 'diagnostics.display.quickSuggestions',
  parameterHints: 'diagnostics.display.parameterHints',
  styles: 'diagnostics.styles',
  srcLsp: 'diagnostics.source.lsp',
  srcXaml: 'diagnostics.source.xaml',
  srcBuild: 'diagnostics.source.build',
  srcGit: 'diagnostics.source.git',
  level: 'diagnostics.highlightLevel',
  maxPerFile: 'diagnostics.maxPerFile',
  overrides: 'diagnostics.codeOverrides',
  groups: 'diagnostics.groups',
  inlineMode: 'diagnostics.inline.mode',
  inlineMin: 'diagnostics.inline.minSeverity',
  inlineMax: 'diagnostics.inline.maxLength',
  inlineOpacity: 'diagnostics.inline.opacity',
  problemsFollow: 'diagnostics.problems.followEditor',
  problemsHints: 'diagnostics.problems.showHints',
  userPresets: 'diagnostics.userPresets',
} as const;
export const SOURCE_KEYS: Record<SourceId, string> = { lsp: SETTING_KEYS.srcLsp, xaml: SETTING_KEYS.srcXaml, build: SETTING_KEYS.srcBuild, git: SETTING_KEYS.srcGit };

export const PAGE_ROOT = ['Editor', 'Inspections & Diagnostics'] as const;

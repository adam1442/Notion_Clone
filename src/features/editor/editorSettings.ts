import type { editor } from 'monaco-editor';
import { useMemo } from 'react';
import { useSettings } from '@/state/settings.store';

/**
 * Declarative editor settings. Agent 8 renders the Settings UI from `EDITOR_SETTING_DEFS`; values live in the shared
 * settings store under `values['editor.*']` (only overrides are persisted). This file has no Monaco runtime import.
 */
import { inlayEditorOption } from '../inlay/monacoOptions';
import { codeLensEditorOptions } from '../codelens/monacoOptions';

export type SettingType = 'boolean' | 'number' | 'string' | 'enum';

export interface SettingDef {
  key: `editor.${string}`;
  type: SettingType;
  default: boolean | number | string;
  title: string;
  description: string;
  enum?: readonly string[];
  min?: number;
  max?: number;
  category: string;
}

const B = (key: string, def: boolean, title: string, description: string, category: string): SettingDef => ({ key: `editor.${key}`, type: 'boolean', default: def, title, description, category });
const N = (key: string, def: number, min: number, max: number, title: string, description: string, category: string): SettingDef => ({ key: `editor.${key}`, type: 'number', default: def, min, max, title, description, category });
const S = (key: string, def: string, title: string, description: string, category: string): SettingDef => ({ key: `editor.${key}`, type: 'string', default: def, title, description, category });
const E = (key: string, def: string, values: readonly string[], title: string, description: string, category: string): SettingDef => ({ key: `editor.${key}`, type: 'enum', default: def, enum: values, title, description, category });

export const EDITOR_SETTING_DEFS: readonly SettingDef[] = [
  S('fontFamily', "'JetBrains Mono'", 'Font family', 'Primary (Latin) editor font. Persian font and fallbacks are appended automatically.', 'Font'),
  S('persianFont', "'Vazirmatn Variable', 'Vazirmatn'", 'Persian font', 'Font used for Arabic-script characters (fallback after the main font).', 'Font'),
  N('fontSize', 13, 8, 40, 'Font size', 'Editor font size in px.', 'Font'),
  N('lineHeight', 20, 0, 80, 'Line height', 'Line height in px (0 = automatic).', 'Font'),
  B('ligatures', false, 'Font ligatures', 'Enable programming ligatures (JetBrains Mono).', 'Font'),
  N('tabSize', 4, 1, 16, 'Tab size', 'Default tab size; .editorconfig overrides it per file.', 'Indentation'),
  B('insertSpaces', true, 'Insert spaces', 'Use spaces for indentation by default; .editorconfig overrides it.', 'Indentation'),
  E('wordWrap', 'off', ['off', 'on', 'bounded', 'wordWrapColumn'], 'Word wrap', 'How long lines are wrapped.', 'Appearance'),
  B('minimap', false, 'Minimap', 'Show the code minimap (costs CPU; off by default).', 'Appearance'),
  B('stickyScroll', true, 'Sticky scroll', 'Keep enclosing scopes visible at the top.', 'Appearance'),
  E('renderWhitespace', 'selection', ['none', 'boundary', 'selection', 'trailing', 'all'], 'Render whitespace', 'When to draw whitespace characters.', 'Appearance'),
  B('bracketColorization', true, 'Bracket pair colorization', 'Color matching brackets (cheap).', 'Appearance'),
  B('folding', true, 'Code folding', 'Show folding controls in the gutter.', 'Appearance'),
  B('smoothScrolling', false, 'Smooth scrolling', 'Animate scrolling (off saves CPU on weak machines).', 'Appearance'),
  E('cursorStyle', 'line', ['line', 'block', 'underline', 'line-thin', 'block-outline', 'underline-thin'], 'Cursor style', 'Shape of the caret.', 'Appearance'),
  E('cursorBlinking', 'blink', ['blink', 'smooth', 'phase', 'expand', 'solid'], 'Cursor blinking', 'Caret blink animation (solid saves CPU).', 'Appearance'),
  E('lineNumbers', 'on', ['on', 'off', 'relative'], 'Line numbers', 'Gutter line numbers.', 'Appearance'),
  S('rulers', '', 'Rulers', 'Comma separated columns, e.g. 100,120.', 'Appearance'),
  B('mouseWheelZoom', false, 'Ctrl+wheel zoom', 'Zoom the editor font with Ctrl + mouse wheel.', 'Appearance'),
  B('showBreadcrumbs', true, 'Show breadcrumbs', 'Show the path + symbol breadcrumbs row above the editor.', 'Appearance'),
  B('formatOnSave', false, 'Format on save', 'Run the registered document formatter before saving.', 'Save'),
  E('autosave', 'onBlur', ['off', 'onBlur', 'afterDelay'], 'Autosave', 'When to save modified files automatically.', 'Save'),
  N('autosaveDelay', 3, 1, 600, 'Autosave delay (s)', 'Idle seconds before saving when autosave is "afterDelay".', 'Save'),
  B('trimWhitespace', false, 'Trim trailing whitespace on save', 'Used when .editorconfig does not specify trim_trailing_whitespace.', 'Save'),
  B('finalNewline', false, 'Insert final newline on save', 'Used when .editorconfig does not specify insert_final_newline.', 'Save'),
  N('largeFileMb', 2, 1, 200, 'Large file threshold (MB)', 'Above this size heavy features (semantic tokens, folding, brackets, occurrences, suggestions) are disabled.', 'Performance'),
  N('hugeFileMb', 20, 2, 500, 'Read-only threshold (MB)', 'Files above this size open read-only with a banner.', 'Performance'),
  N('maxLiveModels', 40, 4, 500, 'Max live models', 'Upper bound on simultaneously loaded text models (inactive clean tabs are unloaded first).', 'Performance'),
  E('persianMonospace', 'auto', ['auto', 'always', 'never'], 'Persian alignment mode', 'Disable Monaco monospace optimizations for models with Arabic-script text so caret/selection stay aligned (auto = only those models).', 'Persian'),
  E('bidiMode', 'auto', ['auto', 'ltr-isolate'], 'Line direction', 'auto = browser bidi; ltr-isolate = every token is an isolated LTR run (keeps punctuation next to Persian strings in logical order).', 'Persian'),
  B('showZwnj', false, 'Show ZWNJ / RLM / LRM markers', 'Draw a thin marker at zero-width joiners and direction marks.', 'Persian'),
  // Editing intelligence (Agent 11). Signature help is controlled by the existing Diagnostics ▸ Display ▸ Parameter hints setting.
  B('autoParens', true, 'Insert parentheses for methods', 'Accepting a method/constructor completion inserts `()`; the caret goes inside when arguments are needed.', 'Editing intelligence'),
  B('autoSemicolon', true, 'Insert semicolon after standalone calls', 'Accepting a method completion that forms a complete statement appends `;` (never inside expressions, conditions or declarations).', 'Editing intelligence'),
  B('autoGenerics', true, 'Insert generic brackets', 'Accepting a generic type (or a generic method whose type arguments cannot be inferred) inserts `<>` and places the caret inside; also pairs `<` in type contexts.', 'Editing intelligence'),
  B('smartEnter', true, 'Smart Enter', 'Enter after `{` moves the brace to its own line, adds a missing `}` and indents the block. Ctrl+Shift+Enter completes the current statement.', 'Editing intelligence'),
  B('autoBraceCompletion', true, 'Auto-close brackets and quotes', 'Insert the matching closer, type over it, and delete empty pairs with Backspace.', 'Editing intelligence'),
  B('formatOnSemicolon', true, 'Format statement on `;`', 'Ask the language server to format the current statement when `;` is typed (C#; needs a server with on-type formatting).', 'Editing intelligence'),
  B('smartIndent', true, 'Smart indentation', 'Indent/outdent automatically after Enter and when typing closing brackets.', 'Editing intelligence'),
  B('smartSemicolon', true, 'Smart semicolon', '`;` typed before closing brackets jumps to the end of the statement and types over an existing `;`.', 'Editing intelligence'),
  B('tabOut', true, 'Tab out of brackets and quotes', 'Tab before `)`, `]`, `>` or a closing quote moves past it.', 'Editing intelligence'),
];

export interface EditorSettings {
  fontFamily: string;
  persianFont: string;
  fontSize: number;
  lineHeight: number;
  ligatures: boolean;
  tabSize: number;
  insertSpaces: boolean;
  wordWrap: string;
  minimap: boolean;
  stickyScroll: boolean;
  renderWhitespace: string;
  bracketColorization: boolean;
  folding: boolean;
  smoothScrolling: boolean;
  cursorStyle: string;
  cursorBlinking: string;
  lineNumbers: string;
  rulers: string;
  mouseWheelZoom: boolean;
  showBreadcrumbs: boolean;
  formatOnSave: boolean;
  autosave: 'off' | 'onBlur' | 'afterDelay';
  autosaveDelay: number;
  trimWhitespace: boolean;
  finalNewline: boolean;
  largeFileMb: number;
  hugeFileMb: number;
  maxLiveModels: number;
  persianMonospace: 'auto' | 'always' | 'never';
  bidiMode: 'auto' | 'ltr-isolate';
  showZwnj: boolean;
  autoParens: boolean;
  autoSemicolon: boolean;
  autoGenerics: boolean;
  smartEnter: boolean;
  autoBraceCompletion: boolean;
  formatOnSemicolon: boolean;
  smartIndent: boolean;
  smartSemicolon: boolean;
  tabOut: boolean;
}

export const EDITOR_DEFAULTS = Object.fromEntries(EDITOR_SETTING_DEFS.map((d) => [d.key.slice(7), d.default])) as unknown as EditorSettings;

/** Merge stored overrides over defaults, validating type, enum membership and numeric range. */
export function resolveEditorSettings(values: Record<string, unknown>): EditorSettings {
  const out: Record<string, unknown> = {};
  for (const d of EDITOR_SETTING_DEFS) {
    const v = values[d.key];
    let ok = false;
    if (d.type === 'boolean') ok = typeof v === 'boolean';
    else if (d.type === 'string') ok = typeof v === 'string';
    else if (d.type === 'enum') ok = typeof v === 'string' && !!d.enum?.includes(v);
    else if (typeof v === 'number' && Number.isFinite(v)) {
      ok = true;
      out[d.key.slice(7)] = Math.min(d.max ?? Infinity, Math.max(d.min ?? -Infinity, v));
      continue;
    }
    out[d.key.slice(7)] = ok ? v : d.default;
  }
  return out as unknown as EditorSettings;
}

export function getEditorSettings(): EditorSettings {
  return resolveEditorSettings(useSettings.getState().values);
}

export function useEditorSettings(): EditorSettings {
  const values = useSettings((s) => s.values);
  return useMemo(() => resolveEditorSettings(values), [values]);
}

export function setEditorSetting(key: keyof EditorSettings, value: unknown): void {
  useSettings.getState().setValue(`editor.${key}`, value);
}

export type LargeMode = 'normal' | 'large' | 'huge';

export interface EditorViewContext {
  /** Model contains Arabic-script text (PersianAwareness). */
  persian: boolean;
  large: LargeMode;
  readOnly: boolean;
}

export const PERSIAN_WORD_SEPARATORS = '`~!@#$%^&*()-=+[{]}\\|;:\'",.<>/?\u060C\u061B\u061F\u00AB\u00BB\u066A\u066C\u066B';

export function buildFontFamily(s: EditorSettings): string {
  return `${s.fontFamily}, ${s.persianFont}, Consolas, monospace`;
}

type Options = editor.IEditorOptions & editor.IGlobalEditorOptions;

/**
 * Monaco options derived from settings + the model being shown. Every non-obvious default is justified in
 * docs/DECISIONS.md (D15). Large-file mode turns off everything that scales with document size.
 */
export function buildEditorOptions(s: EditorSettings, ctx: EditorViewContext): Options {
  const large = ctx.large !== 'normal';
  const rulers = s.rulers
    .split(',')
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  return {
    fontFamily: buildFontFamily(s),
    fontSize: s.fontSize,
    lineHeight: s.lineHeight,
    fontLigatures: s.ligatures,
    wordWrap: s.wordWrap as Options['wordWrap'],
    minimap: { enabled: s.minimap && !large },
    stickyScroll: { enabled: s.stickyScroll && !large },
    renderWhitespace: s.renderWhitespace as Options['renderWhitespace'],
    bracketPairColorization: { enabled: s.bracketColorization && !large, independentColorPoolPerBracketType: false },
    guides: { bracketPairs: false, indentation: true },
    folding: s.folding && !large,
    occurrencesHighlight: large ? 'off' : 'singleFile',
    wordBasedSuggestions: large ? 'off' : 'currentDocument',
    'semanticHighlighting.enabled': !large,
    smoothScrolling: s.smoothScrolling,
    cursorStyle: s.cursorStyle as Options['cursorStyle'],
    cursorBlinking: s.cursorBlinking as Options['cursorBlinking'],
    cursorSmoothCaretAnimation: 'off',
    lineNumbers: s.lineNumbers as Options['lineNumbers'],
    rulers,
    mouseWheelZoom: s.mouseWheelZoom,
    // Inlay hints / CodeLens: driven by `inlay.*` / `codelens.*` (Power Save + large-file aware; see their monacoOptions).
    inlayHints: inlayEditorOption(s.fontSize, large),
    ...codeLensEditorOptions(s.fontSize, large),
    automaticLayout: false,
    contextmenu: false,
    fixedOverflowWidgets: true,
    scrollBeyondLastLine: true,
    accessibilitySupport: 'off',
    renderLineHighlight: 'all',
    matchBrackets: large ? 'never' : 'always',
    readOnly: ctx.readOnly,
    wordSeparators: PERSIAN_WORD_SEPARATORS,
    unicodeHighlight: { ambiguousCharacters: false, invisibleCharacters: false, nonBasicASCII: false, includeComments: false, includeStrings: false },
    disableMonospaceOptimizations: s.persianMonospace === 'always' || (s.persianMonospace === 'auto' && ctx.persian),
    maxTokenizationLineLength: 10000,
    scrollbar: { verticalScrollbarSize: 12, horizontalScrollbarSize: 12, useShadows: false },
    padding: { top: 4, bottom: 4 },
    links: !large,
    colorDecorators: false,
    // Editing intelligence: Monaco-native pieces (everything else lives in ./intelligence).
    autoClosingBrackets: s.autoBraceCompletion ? 'languageDefined' : 'never',
    autoClosingQuotes: s.autoBraceCompletion ? 'languageDefined' : 'never',
    autoClosingOvertype: s.autoBraceCompletion ? 'always' : 'never',
    autoClosingDelete: s.autoBraceCompletion ? 'always' : 'never',
    autoIndent: s.smartIndent ? 'full' : 'keep',
    formatOnType: s.formatOnSemicolon,
    acceptSuggestionOnEnter: 'on',
    acceptSuggestionOnCommitCharacter: true,
    suggestSelection: 'recentlyUsedByPrefix',
    suggest: { filterGraceful: true, localityBonus: true, snippetsPreventQuickSuggestions: false, showStatusBar: false },
  };
}

/** Apply settings to a live editor (called on settings change and whenever the shown model changes). */
export function applyToEditor(ed: editor.IStandaloneCodeEditor, s: EditorSettings, ctx: EditorViewContext): void {
  ed.updateOptions(buildEditorOptions(s, ctx));
}

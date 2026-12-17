import type { SettingDefinition } from '@/features/settings/types';
import { PAGE_ROOT, SETTING_KEYS as K } from './types';

const page = (name: string): string[] => [...PAGE_ROOT, name];
const DISPLAY = page('Display');
const SOURCES = page('Sources & Filters');
const CODES = page('Severity by Code & Groups');
const GUTTER = page('Gutter, Ruler & Inline');
const PRESETS = page('Presets');

type Def = Omit<SettingDefinition, 'scope'> & { scope?: SettingDefinition['scope'] };
const d = (x: Def): SettingDefinition => ({ scope: 'app', ...x });

/** Declarative registry entries (search, Find Action, reset, import/export). The pages render these with their own panels. */
export const DIAGNOSTICS_DEFINITIONS: SettingDefinition[] = [
  d({ key: K.squiggles, type: 'boolean', default: true, title: 'Show squiggles (validation decorations)', description: 'Master switch for underlines under errors, warnings, suggestions and hints.', category: DISPLAY }),
  d({ key: K.showUnused, type: 'boolean', default: true, title: 'Fade unused code', description: 'Dim code reported as unnecessary (unused usings, locals, …).', category: DISPLAY }),
  d({ key: K.showDeprecated, type: 'boolean', default: true, title: 'Strike through deprecated code', description: 'Draw a line through obsolete / deprecated symbols.', category: DISPLAY }),
  d({ key: K.lightbulb, type: 'enum', default: 'onCode', enum: ['off', 'onCode', 'on'], enumLabels: { off: 'Off', onCode: 'On code', on: 'Always' }, title: 'Lightbulb (quick fixes)', description: 'When the quick-fix lightbulb appears in the gutter.', category: DISPLAY }),
  d({ key: K.hoverDelay, type: 'number', default: 300, min: 0, max: 3000, step: 50, unit: 'ms', title: 'Hover delay', description: 'Delay before the diagnostic hover appears.', category: DISPLAY }),
  d({ key: K.hoverSticky, type: 'boolean', default: true, title: 'Sticky hover', description: 'Keep the hover open while the pointer moves into it (needed to click quick fixes).', category: DISPLAY }),
  d({ key: K.quickSuggestions, type: 'boolean', default: true, title: 'Quick suggestions while typing', description: 'Show completion proposals automatically while typing code.', category: DISPLAY }),
  d({ key: K.parameterHints, type: 'boolean', default: true, title: 'Parameter hints', description: 'Show signature help when typing a call.', category: DISPLAY }),
  d({ key: K.styles, type: 'custom', default: {}, title: 'Per-severity styles', description: 'Underline style, colors, strikethrough, background, opacity and marks for Error / Warning / Suggestion / Hint / Unnecessary / Deprecated (edited on the Display page).', category: DISPLAY }),
  d({ key: K.srcLsp, type: 'boolean', default: true, scope: 'workspace', title: 'Show C# language server diagnostics', description: 'Roslyn / csharp-ls compiler and analyzer diagnostics.', category: SOURCES }),
  d({ key: K.srcXaml, type: 'boolean', default: true, scope: 'workspace', title: 'Show XAML diagnostics', description: 'Diagnostics of the built-in XAML service.', category: SOURCES }),
  d({ key: K.srcBuild, type: 'boolean', default: true, scope: 'workspace', title: 'Show build output diagnostics', description: 'Errors and warnings parsed from the last build.', category: SOURCES }),
  d({ key: K.srcGit, type: 'boolean', default: true, scope: 'workspace', title: 'Show Git conflict diagnostics', description: 'Markers published for merge-conflict regions.', category: SOURCES }),
  d({ key: K.level, type: 'enum', default: 'all', enum: ['all', 'errors', 'syntax'], enumLabels: { all: 'All problems', errors: 'Errors only', syntax: 'Syntax only (no diagnostics)' }, scope: 'workspace', title: 'Default highlighting level', description: 'Level used by files without their own highlighting level (status bar widget).', category: SOURCES }),
  d({ key: K.maxPerFile, type: 'number', default: 500, min: 10, max: 5000, step: 50, title: 'Maximum markers per file', description: 'The most severe markers are kept when a file exceeds this number.', category: SOURCES }),
  d({ key: K.problemsFollow, type: 'boolean', default: false, title: 'Problems window uses editor filters', description: 'Apply source / severity / override / group filters to the Problems window too.', category: SOURCES }),
  d({ key: K.problemsHints, type: 'boolean', default: true, title: 'Show hints in Problems', description: 'Include hint-level diagnostics in the Problems window.', category: SOURCES }),
  d({ key: K.overrides, type: 'custom', default: {}, scope: 'workspace', title: 'Severity by diagnostic code', description: 'Client-side severity override per diagnostic code (Default / Error / Warning / Suggestion / Hint / Hidden). Presentation only.', category: CODES }),
  d({ key: K.groups, type: 'custom', default: {}, scope: 'workspace', title: 'Code groups', description: 'Show/hide or force a severity for groups of diagnostic codes (Nullable, Unused code, Obsolete, Style, Analyzers, XAML, Build).', category: CODES }),
  d({ key: K.inlineMode, type: 'enum', default: 'off', enum: ['off', 'currentLine', 'allLines'], enumLabels: { off: 'Off', currentLine: 'Current line', allLines: 'All visible lines' }, title: 'Inline messages (error lens)', description: 'Show the diagnostic message at the end of the line. Off by default (CPU); disabled in Power Save Mode.', category: GUTTER }),
  d({ key: K.inlineMin, type: 'enum', default: 'warning', enum: ['error', 'warning', 'info', 'hint'], enumLabels: { error: 'Error', warning: 'Warning', info: 'Suggestion', hint: 'Hint' }, title: 'Inline message minimum severity', description: 'Lines with only less severe diagnostics get no inline message.', category: GUTTER }),
  d({ key: K.inlineMax, type: 'number', default: 120, min: 20, max: 400, step: 10, unit: 'chars', title: 'Inline message maximum length', description: 'Longer messages are truncated with an ellipsis.', category: GUTTER }),
  d({ key: K.inlineOpacity, type: 'number', default: 0.7, min: 0.2, max: 1, step: 0.05, title: 'Inline message opacity', description: 'Font opacity of inline messages.', category: GUTTER }),
  d({ key: K.userPresets, type: 'custom', default: [], title: 'Custom diagnostics presets', description: 'Presets saved from the current diagnostics appearance settings.', category: PRESETS }),
];

export const DIAGNOSTICS_KEYWORDS = ['underline', 'squiggle', 'strikethrough', 'warning', 'error', 'color', 'nullable', 'suppress', 'error lens', 'inspections', 'severity', 'hint', 'suggestion', 'editorconfig', 'highlighting level'];

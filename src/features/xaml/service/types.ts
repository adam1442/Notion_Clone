import type { Catalog } from '../catalog/catalog';
import type { Range } from '../parser/types';

export type Sev = 'off' | 'hint' | 'warning' | 'error';

/** Everything the language core reads from settings (the feature layer maps `xaml.*` keys onto this). */
export interface XamlSettings {
  enabled: boolean;
  diagnosticsEnabled: boolean;
  unknownSymbols: 'off' | 'hint' | 'warning';
  invalidValues: Sev;
  duplicateNames: Sev;
  duplicateKeys: Sev;
  gridIndexes: Sev;
  /** `xaml.gridShorthandInvalid` / `xaml.gridShorthandDuplicate`. */
  gridShorthand: Sev;
  /** `xaml.attachedNotApplicable` (Grid.Row on a child of StackPanel …). */
  attachedNotApplicable: Sev;
  /** `xaml.featureNeedsNet9/10/…`: member newer than the project's WPF version. */
  featureNeedsNet: Sev;
  /** `xaml.fontNotInstalled`: FontFamily names missing from the installed-font list of the preview host (only once that list is loaded). */
  fontNotInstalled: Sev;
  /** Grid definitions written by snippets/refactorings: `auto` = shorthand only when the owning project targets net10+. */
  preferGridShorthand: 'auto' | 'always' | 'never';
  misplacedMembers: Sev;
  unusedPrefixes: 'off' | 'hint';
  /** W5 `xaml.inspections.<id>` severity overrides (Rider-class inspections; defaults live in inspections/inspections.ts). */
  inspections?: Record<string, Sev>;
  /** Power Save: only the cheap structural inspections run. */
  lowPower?: boolean;
  semanticHighlighting: boolean;
  autoCloseTags: boolean;
  /** Monaco native linked editing (rename the tag pair while typing in one name) for XAML models. */
  linkedEditing: boolean;
  /** Deterministic fallback that mirrors name edits into the partner tag (see tagSync.ts). */
  tagPairSync: boolean;
  typingEndTagOnSlash: boolean;
  typingSelfClose: boolean;
  typingEqualsQuotes: boolean;
  typingBraceSuggest: boolean;
  typingAlignAttributes: boolean;
  snippetAttributes: boolean;
  maxFileSizeKB: number;
  extraCatalogPaths: string[];
}

export const DEFAULT_SETTINGS: XamlSettings = {
  enabled: true,
  diagnosticsEnabled: true,
  unknownSymbols: 'hint',
  invalidValues: 'warning',
  duplicateNames: 'warning',
  duplicateKeys: 'warning',
  gridIndexes: 'warning',
  gridShorthand: 'error',
  attachedNotApplicable: 'hint',
  featureNeedsNet: 'warning',
  fontNotInstalled: 'hint',
  preferGridShorthand: 'auto',
  misplacedMembers: 'warning',
  unusedPrefixes: 'hint',
  semanticHighlighting: true,
  autoCloseTags: true,
  linkedEditing: true,
  tagPairSync: true,
  typingEndTagOnSlash: true,
  typingSelfClose: true,
  typingEqualsQuotes: true,
  typingBraceSuggest: true,
  typingAlignAttributes: true,
  snippetAttributes: true,
  maxFileSizeKB: 500,
  extraCatalogPaths: [],
};

export type CompletionKind = 'class' | 'property' | 'event' | 'enumMember' | 'keyword' | 'value' | 'snippet' | 'module' | 'color' | 'file' | 'folder' | 'variable' | 'constant' | 'function' | 'struct';

export interface CompletionEntry {
  label: string;
  kind: CompletionKind;
  insertText: string;
  isSnippet?: boolean;
  detail?: string;
  documentation?: string;
  sortText: string;
  filterText?: string;
  /** Text that replaces [range.start, caret] on insert and [range.start, range.end] on replace. */
  range: Range;
  commitCharacters?: string[];
  /** Strike-through in the list (`[Obsolete]` member). */
  deprecated?: boolean;
  /** Re-open the suggest widget after accepting. */
  retrigger?: boolean;
  preselect?: boolean;
  /** Extra edits applied with the completion (outside the replaced range), e.g. an `xmlns:` declaration on the root element. */
  additionalEdits?: { range: Range; text: string }[];
  /** Command run after the completion is accepted (registered by X2: `xaml.createHandler`). */
  command?: { id: string; args?: unknown };
}

export type DiagSeverityName = 'error' | 'warning' | 'info' | 'hint';

export interface XamlDiagnostic {
  range: Range;
  message: string;
  severity: DiagSeverityName;
  code: string;
  /** Renders faded (unnecessary code). */
  unnecessary?: boolean;
}

export interface HoverResult {
  range: Range;
  markdown: string;
}

export type SymbolKindName = 'class' | 'struct' | 'function' | 'key' | 'variable' | 'property' | 'field' | 'event' | 'namespace' | 'object';

export interface XamlSymbol {
  name: string;
  detail: string;
  kind: SymbolKindName;
  range: Range;
  selectionRange: Range;
  children: XamlSymbol[];
}

export interface FoldingEntry {
  startLine: number;
  endLine: number;
  kind?: 'comment' | 'region';
}

export type SemType =
  | 'class' | 'struct' | 'property' | 'event' | 'keyword' | 'enumMember' | 'method' | 'variable' | 'constant' | 'string' | 'number'
  | 'xamlPrefix' | 'xamlMarkupExtension' | 'xamlAttachedProperty';

export interface SemToken {
  line: number;
  start: number;
  length: number;
  type: SemType;
  /** Bit flags in the shared legend order: deprecated, static, abstract, async, readonly. */
  modifiers: number;
}

export interface CompletionEnv {
  /** Workspace-relative file lookup for `Source=`/`StartupUri=` (extensions without dot). */
  files?: (exts: string[]) => string[];
}

export interface ServiceDeps {
  catalog: Catalog;
  settings: () => XamlSettings;
}

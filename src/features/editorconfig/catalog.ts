import { CS_FORMAT_OPTIONS } from './catalogCsFormat';
import { CS_STYLE_OPTIONS } from './catalogCsStyle';
import { DOTNET_OPTIONS } from './catalogDotnet';
import { GENERAL_OPTIONS } from './catalogGeneral';
import type { OptDef, PageId } from './catalogTypes';

export * from './catalogTypes';

export const ALL_OPTIONS: readonly OptDef[] = [...GENERAL_OPTIONS, ...CS_FORMAT_OPTIONS, ...CS_STYLE_OPTIONS, ...DOTNET_OPTIONS];
const BY_KEY = new Map<string, OptDef>(ALL_OPTIONS.map((o) => [o.key.toLowerCase(), o]));

export const optionByKey = (key: string): OptDef | undefined => BY_KEY.get(key.toLowerCase());
export const optionsOfPage = (page: PageId): OptDef[] => ALL_OPTIONS.filter((o) => o.page === page);

export const PAGES: { id: PageId | 'naming' | 'analyzers'; title: string }[] = [
  { id: 'general', title: 'General' },
  { id: 'csFormat', title: 'C# formatting' },
  { id: 'csStyle', title: 'C# code style' },
  { id: 'dotnetStyle', title: '.NET code style' },
  { id: 'naming', title: 'Naming rules' },
  { id: 'analyzers', title: 'Analyzer severities' },
];

/** Case-insensitive search over key, label, description and group. */
export function searchOptions(query: string): OptDef[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const terms = q.split(/\s+/);
  return ALL_OPTIONS.filter((o) => {
    const hay = `${o.key} ${o.label} ${o.desc} ${o.group}`.toLowerCase();
    return terms.every((t) => hay.includes(t));
  });
}

/** Key prefixes that belong to dedicated pages (naming rules, analyzers) and are therefore “known”. */
export const KNOWN_PREFIXES = ['dotnet_naming_rule.', 'dotnet_naming_symbols.', 'dotnet_naming_style.', 'dotnet_diagnostic.', 'dotnet_analyzer_diagnostic.'];
const STANDARD_KEYS = new Set(['root', 'indent_style', 'indent_size', 'tab_width', 'end_of_line', 'charset', 'trim_trailing_whitespace', 'insert_final_newline', 'max_line_length', 'csharp_preferred_modifier_order', 'dotnet_style_prefer_collection_expression', 'dotnet_remove_unnecessary_suppression_exclusions', 'file_header_template', 'dotnet_analyzer_diagnostic.severity', 'generated_code']);

export function isKnownKey(key: string): boolean {
  const k = key.toLowerCase();
  return BY_KEY.has(k) || STANDARD_KEYS.has(k) || KNOWN_PREFIXES.some((p) => k.startsWith(p));
}

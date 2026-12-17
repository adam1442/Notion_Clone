import { getSetting } from '@/features/settings/api';
import type { SettingDefinition } from '@/features/settings/types';
import { DEFAULT_SETTINGS, type Sev, type XamlSettings } from './service/types';

const CAT = ['Editor', 'XAML'];
const sevEnum = ['off', 'hint', 'warning', 'error'] as const;
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });
const sev = (key: string, def: Sev, title: string, description: string): SettingDefinition =>
  d(key, 'enum', def, title, { enum: sevEnum, description, group: 'Diagnostics', visibleWhen: (get) => get('xaml.diagnostics.enabled') !== false });

/** `xaml.*` settings (rendered by the Settings dialog under Editor ▸ XAML). */
export const XAML_DEFINITIONS: SettingDefinition[] = [
  d('xaml.enabled', 'boolean', true, 'Enable XAML language features', { description: 'Completion, hover, diagnostics, symbols and semantic highlighting for .xaml files (the Monarch grammar always stays on).', group: 'General' }),
  d('xaml.semanticHighlighting', 'boolean', true, 'Semantic highlighting', { description: 'Classifies types, properties, attached properties, enum values, markup extensions and resource keys. Off in Power Save Mode.', group: 'General' }),
  d('xaml.autoCloseTags', 'boolean', true, 'Auto-close tags', { description: 'Inserts </Name> when you type > and completes the end tag after </.', group: 'General' }),
  d('xaml.completion.snippetAttributes', 'boolean', true, 'Insert ="" with attribute names', { description: 'Accepting an attribute completion inserts Name="" with the caret inside the quotes.', group: 'General' }),
  d('xaml.maxFileSizeKB', 'number', 500, 'Largest file with XAML intelligence (KB)', { min: 50, max: 10000, step: 50, unit: 'KB', description: 'Bigger documents only get syntax highlighting.', group: 'General' }),
  d('xaml.catalog.extraPaths', 'string[]', [], 'Extra catalog paths', { description: 'Files or folders with XAML catalog JSON (third-party control libraries). <workspace>/.kekenik/xaml-catalog is always read.', group: 'Catalog' }),
  d('xaml.diagnostics.enabled', 'boolean', true, 'Schema diagnostics', { description: 'Warnings from the built-in WPF catalog. Malformed-XML errors are always reported.', group: 'Diagnostics' }),
  d('xaml.diagnostics.unknownSymbols', 'enum', 'hint', 'Unknown elements and attributes', { enum: ['off', 'hint', 'warning'], description: 'Severity for names that are not in the built-in catalog (they may still be valid).', group: 'Diagnostics', visibleWhen: (get) => get('xaml.diagnostics.enabled') !== false }),
  sev('xaml.diagnostics.invalidValues', 'warning', 'Invalid values', 'Enum, Thickness, GridLength, number and Boolean literals that cannot be parsed.'),
  sev('xaml.diagnostics.duplicateNames', 'warning', 'Duplicate names', 'The same x:Name / Name twice in one name scope.'),
  sev('xaml.diagnostics.duplicateKeys', 'warning', 'Duplicate resource keys', 'The same x:Key twice in one ResourceDictionary.'),
  sev('xaml.diagnostics.gridIndexes', 'warning', 'Grid row/column out of range', 'Grid.Row / Grid.Column beyond the declared definitions.'),
  sev('xaml.diagnostics.misplacedMembers', 'warning', 'Misplaced members', 'Property elements on the wrong owner, x:Class outside the root.'),
  d('xaml.diagnostics.unusedPrefixes', 'enum', 'hint', 'Unused namespace prefixes', { enum: ['off', 'hint'], description: 'Fades xmlns declarations that are never used.', group: 'Diagnostics', visibleWhen: (get) => get('xaml.diagnostics.enabled') !== false }),
];

const read = <T,>(key: string, fallback: T): T => {
  try {
    const v = getSetting<T>(key);
    return v === undefined || v === null ? fallback : v;
  } catch {
    return fallback;
  }
};

export function getXamlSettings(): XamlSettings {
  const D = DEFAULT_SETTINGS;
  return {
    enabled: read('xaml.enabled', D.enabled),
    diagnosticsEnabled: read('xaml.diagnostics.enabled', D.diagnosticsEnabled),
    unknownSymbols: read('xaml.diagnostics.unknownSymbols', D.unknownSymbols),
    invalidValues: read('xaml.diagnostics.invalidValues', D.invalidValues),
    duplicateNames: read('xaml.diagnostics.duplicateNames', D.duplicateNames),
    duplicateKeys: read('xaml.diagnostics.duplicateKeys', D.duplicateKeys),
    gridIndexes: read('xaml.diagnostics.gridIndexes', D.gridIndexes),
    misplacedMembers: read('xaml.diagnostics.misplacedMembers', D.misplacedMembers),
    unusedPrefixes: read('xaml.diagnostics.unusedPrefixes', D.unusedPrefixes),
    semanticHighlighting: read('xaml.semanticHighlighting', D.semanticHighlighting),
    autoCloseTags: read('xaml.autoCloseTags', D.autoCloseTags),
    snippetAttributes: read('xaml.completion.snippetAttributes', D.snippetAttributes),
    maxFileSizeKB: read('xaml.maxFileSizeKB', D.maxFileSizeKB),
    extraCatalogPaths: read<string[]>('xaml.catalog.extraPaths', D.extraCatalogPaths),
  };
}

import { getSetting } from '@/features/settings/api';
import type { SettingDefinition } from '@/features/settings/types';
import { isPowerSave } from '@/features/resources/powerSave';
import { INSPECTION_IDS, INSPECTIONS } from './inspections/inspections';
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
  d('xaml.linkedEditing', 'boolean', true, 'Rename tag pairs together', { description: 'Editing the name in a start tag also edits the end tag (and the other way round). Uses Monaco linked editing.', group: 'Typing' }),
  d('xaml.typing.tagPairSync', 'boolean', true, 'Tag pair sync (fallback)', { description: 'Deterministic fallback for the linked rename: mirrors a name edit into the partner tag immediately, even when you start typing right after moving into the name.', group: 'Typing' }),
  d('xaml.typing.endTagOnSlash', 'boolean', true, 'Complete end tag after </', { description: 'Typing </ completes the name of the nearest unclosed element and the >. Needs Auto-close tags.', group: 'Typing', visibleWhen: (get) => get('xaml.autoCloseTags') !== false }),
  d('xaml.typing.selfClose', 'boolean', true, 'Complete /> inside a start tag', { description: 'Typing / after an attribute (or the tag name) inserts the >.', group: 'Typing' }),
  d('xaml.typing.equalsQuotes', 'boolean', true, 'Insert quotes after =', { description: 'Typing = after an attribute name inserts "" with the caret inside and opens suggestions.', group: 'Typing' }),
  d('xaml.typing.braceSuggest', 'boolean', true, 'Suggest markup extensions after {', { description: 'Typing { at the start of an attribute value opens the markup-extension list.', group: 'Typing' }),
  d('xaml.typing.alignAttributes', 'boolean', true, 'Align attributes on Enter', { description: 'Enter inside a start tag indents the new line to the first attribute.', group: 'Typing' }),
  d('xaml.completion.snippetAttributes', 'boolean', true, 'Insert ="" with attribute names', { description: 'Accepting an attribute completion inserts Name="" with the caret inside the quotes.', group: 'General' }),
  d('xaml.maxFileSizeKB', 'number', 500, 'Largest file with XAML intelligence (KB)', { min: 50, max: 10000, step: 50, unit: 'KB', description: 'Bigger documents only get syntax highlighting.', group: 'General' }),
  d('xaml.catalog.extraPaths', 'string[]', [], 'Extra catalog paths', { description: 'Files or folders with XAML catalog JSON (third-party control libraries). <workspace>/.kekenik/xaml-catalog is always read.', group: 'Catalog' }),
  d('xaml.diagnostics.enabled', 'boolean', true, 'Schema diagnostics', { description: 'Warnings from the built-in WPF catalog. Malformed-XML errors are always reported.', group: 'Diagnostics' }),
  d('xaml.diagnostics.unknownSymbols', 'enum', 'hint', 'Unknown elements and attributes', { enum: ['off', 'hint', 'warning'], description: 'Severity for names that are not in the built-in catalog (they may still be valid).', group: 'Diagnostics', visibleWhen: (get) => get('xaml.diagnostics.enabled') !== false }),
  sev('xaml.diagnostics.invalidValues', 'warning', 'Invalid values', 'Enum, Thickness, GridLength, number and Boolean literals that cannot be parsed.'),
  sev('xaml.diagnostics.duplicateNames', 'warning', 'Duplicate names', 'The same x:Name / Name twice in one name scope.'),
  sev('xaml.diagnostics.duplicateKeys', 'warning', 'Duplicate resource keys', 'The same x:Key twice in one ResourceDictionary.'),
  sev('xaml.diagnostics.gridIndexes', 'warning', 'Grid row/column out of range', 'Grid.Row / Grid.Column beyond the declared definitions.'),
  sev('xaml.diagnostics.gridShorthand', 'error', 'Grid shorthand errors', 'Invalid ColumnDefinitions="…"/RowDefinitions="…" strings and shorthand used together with <Grid.ColumnDefinitions>.'),
  sev('xaml.diagnostics.attachedNotApplicable', 'hint', 'Attached property not applicable', 'Grid.Row on a child of StackPanel, DockPanel.Dock outside a DockPanel … (WPF silently ignores them).'),
  sev('xaml.diagnostics.featureNeedsNet', 'warning', 'Feature newer than the project', 'Grid shorthand (.NET 10), ThemeMode (.NET 9) … used in a project that targets an older WPF. Only a hint when the project is unknown.'),
  sev('xaml.diagnostics.fontNotInstalled', 'hint', 'Font not installed', 'A FontFamily that is not installed on this PC (system, per-user or project fonts as the preview host sees them). Only reported once the font list has been loaded; never for bindings, resources, pack:// or Folder/#Family forms.'),
  d('xaml.preferGridShorthand', 'enum', 'auto', 'Grid definitions: shorthand', { enum: ['auto', 'always', 'never'], description: 'Snippets and Grid refactorings write ColumnDefinitions="*,Auto" (.NET 10) instead of <Grid.ColumnDefinitions>. auto = only when the owning project targets net10.0+.', group: 'General' }),
  sev('xaml.diagnostics.misplacedMembers', 'warning', 'Misplaced members', 'Property elements on the wrong owner, x:Class outside the root.'),
  d('xaml.diagnostics.unusedPrefixes', 'enum', 'hint', 'Unused namespace prefixes', { enum: ['off', 'hint'], description: 'Fades xmlns declarations that are never used.', group: 'Diagnostics', visibleWhen: (get) => get('xaml.diagnostics.enabled') !== false }),
  // W5: Rider-class inspections (severity per rule; all but the cheap structural ones pause in Power Save)
  ...INSPECTION_IDS.map((id) => sev(`xaml.inspections.${id}`, INSPECTIONS[id].default, INSPECTIONS[id].title, INSPECTIONS[id].description)),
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
    gridShorthand: read('xaml.diagnostics.gridShorthand', D.gridShorthand),
    attachedNotApplicable: read('xaml.diagnostics.attachedNotApplicable', D.attachedNotApplicable),
    featureNeedsNet: read('xaml.diagnostics.featureNeedsNet', D.featureNeedsNet),
    fontNotInstalled: read('xaml.diagnostics.fontNotInstalled', D.fontNotInstalled),
    preferGridShorthand: read('xaml.preferGridShorthand', D.preferGridShorthand),
    misplacedMembers: read('xaml.diagnostics.misplacedMembers', D.misplacedMembers),
    unusedPrefixes: read('xaml.diagnostics.unusedPrefixes', D.unusedPrefixes),
    inspections: Object.fromEntries(INSPECTION_IDS.map((id) => [id, read<Sev>(`xaml.inspections.${id}`, INSPECTIONS[id].default)])),
    lowPower: isPowerSave(),
    semanticHighlighting: read('xaml.semanticHighlighting', D.semanticHighlighting),
    autoCloseTags: read('xaml.autoCloseTags', D.autoCloseTags),
    linkedEditing: read('xaml.linkedEditing', D.linkedEditing),
    tagPairSync: read('xaml.typing.tagPairSync', D.tagPairSync),
    typingEndTagOnSlash: read('xaml.typing.endTagOnSlash', D.typingEndTagOnSlash),
    typingSelfClose: read('xaml.typing.selfClose', D.typingSelfClose),
    typingEqualsQuotes: read('xaml.typing.equalsQuotes', D.typingEqualsQuotes),
    typingBraceSuggest: read('xaml.typing.braceSuggest', D.typingBraceSuggest),
    typingAlignAttributes: read('xaml.typing.alignAttributes', D.typingAlignAttributes),
    snippetAttributes: read('xaml.completion.snippetAttributes', D.snippetAttributes),
    maxFileSizeKB: read('xaml.maxFileSizeKB', D.maxFileSizeKB),
    extraCatalogPaths: read<string[]>('xaml.catalog.extraPaths', D.extraCatalogPaths),
  };
}

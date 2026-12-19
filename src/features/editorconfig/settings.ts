import type { SettingDefinition } from '@/features/settings/types';

const PAGE = ['Editor', 'EditorConfig'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, description: string, group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  key, type, default: def, title, description, category: PAGE, scope: 'app', group, ...extra,
});

/** Declarative settings of the visual .editorconfig editor (rendered by the settings registry). */
export const EDITORCONFIG_DEFINITIONS: SettingDefinition[] = [
  d('editorconfig.openInVisual', 'boolean', false, 'Open .editorconfig in the visual editor', 'Off: the raw text editor stays the normal editor and the “Visual editor” button switches per file.', 'Mode'),
  d('editorconfig.showPreviews', 'boolean', false, 'Expand before / after previews', 'Open the code preview of every option by default. Each option also has an eye button.', 'Options'),
  d('editorconfig.showEffective', 'boolean', true, 'Show effective value and origin', 'Resolves the value for the chosen file (nearest .editorconfig wins) and shows where it comes from.', 'Options'),
  d('editorconfig.hintUnknownKeys', 'boolean', false, 'Hint unknown keys', 'Mark keys that are not in the curated catalog. Off by default: many valid keys are intentionally not listed.', 'Validation'),
  d('editorconfig.countMatches', 'boolean', true, 'Count matched files for every section', 'Counts indexed files per glob in the background (only for the selected section in Power Save Mode).', 'Sections'),
];

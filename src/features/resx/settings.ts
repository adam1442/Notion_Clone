import type { SettingDefinition } from '@/features/settings/types';

const PAGE = ['Languages & Frameworks', 'Resources (.resx)'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, description: string, group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  key, type, default: def, title, description, category: PAGE, scope: 'app', group, ...extra,
});

/** Declarative settings of the .resx editor (rendered by the settings registry). */
export const RESX_DEFINITIONS: SettingDefinition[] = [
  d('resx.useGridEditor', 'boolean', true, 'Open .resx files in the grid editor', 'Off: .resx files open as plain XML (the grid stays available through “Open Resources Grid”).', 'Editor'),
  d('resx.autoSave', 'boolean', true, 'Save grid edits automatically', 'Writes changed files ~0.8 s after the last edit (a Local History snapshot is taken before every write). Off: press Ctrl+S in the grid.', 'Editor'),
  d('resx.insertOrder', 'enum', 'alphabetical', 'Position of new entries', 'Alphabetical keeps the file sorted for clean diffs; “file order” appends at the end.', 'Editor', { enum: ['alphabetical', 'file'], enumLabels: { alphabetical: 'Alphabetical', file: 'End of file' } }),
  d('resx.defaultCultures', 'string', 'fa,en', 'Default cultures', 'Comma separated list offered first in “Add culture” (for example fa,en or fa,en-US).', 'Cultures'),
  d('resx.keyNaming', 'enum', 'PascalCase', 'Key naming style (suggested keys)', 'Used by “Extract to resource” and “Add row” when a key is derived from text. Persian letters are kept (valid C# identifiers).', 'Cultures', { enum: ['PascalCase', 'Snake_Case', 'keep'], enumLabels: { PascalCase: 'PascalCase', Snake_Case: 'Snake_Case', keep: 'Keep words, join with _' } }),
  d('resx.designerMode', 'enum', 'onSave', 'Designer generation', 'On save: regenerate X.Designer.cs whenever the neutral .resx is written and its csproj entry uses ResXFileCodeGenerator / PublicResXFileCodeGenerator. Manual: only through “Generate Designer”.', 'Designer', { enum: ['onSave', 'manual'], enumLabels: { onSave: 'Regenerate on save', manual: 'Manual only' } }),
  d('resx.designerAccess', 'enum', 'internal', 'Default class visibility (new Designer)', 'Used when “Generate Designer” has no generator metadata to read. Existing PublicResXFileCodeGenerator entries always give a public class.', 'Designer', { enum: ['internal', 'public'] }),
  d('resx.csvDelimiter', 'enum', 'semicolon', 'CSV delimiter', 'Excel in many locales (including Persian/European settings) expects semicolons; use comma for US-style Excel.', 'CSV', { enum: ['comma', 'semicolon', 'tab'], enumLabels: { comma: 'Comma ( , )', semicolon: 'Semicolon ( ; )', tab: 'Tab' } }),
  d('resx.csvBom', 'boolean', true, 'Write CSV as UTF-8 with BOM', 'Excel needs the BOM to display Persian text correctly.', 'CSV'),
];

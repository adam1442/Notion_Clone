import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Editor', 'Postfix Templates'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });

/** `postfix.*` — rendered by Settings ▸ Editor ▸ Postfix Templates (the page also has a custom panel for the template lists). */
export const POSTFIX_DEFINITIONS: SettingDefinition[] = [
  d('postfix.enabled', 'boolean', true, 'Enable postfix templates', { description: 'After `expr.` offers `.if`, `.foreach`, `.var`, … in the completion list (C# files).', group: 'General', order: 1 }),
  d('postfix.disableInCommentsAndStrings', 'boolean', true, 'Not in comments and strings', { description: 'Do not offer templates when the dot is inside a comment or a string literal.', group: 'General', order: 2 }),
  d('postfix.disableInPowerSave', 'boolean', false, 'Disable in Power Save Mode', { description: 'The scan is cheap (bounded to 4 000 characters), so this is off by default.', group: 'General', order: 3 }),
  d('postfix.typeAware', 'boolean', true, 'Hide templates that cannot apply', { description: 'Uses literals, well-known method names and the nearest declaration in the file. When the type is unknown the template is still offered (ranked lower).', group: 'General', order: 4 }),
  d('postfix.maxFileKB', 'number', 500, 'Largest file with postfix templates (KB)', { min: 50, max: 5000, step: 50, unit: 'KB', group: 'General', order: 5 }),
  d('postfix.disabledBuiltIns', 'string[]', [], 'Disabled built-in templates', { description: 'Keys of built-in templates that are switched off (managed by the list above).', group: 'Templates', order: 10 }),
  d('postfix.userTemplates', 'custom', [], 'User templates (JSON)', { description: 'Array of { key, description, template, applicableWhen?: any|bool|enumerable|nullable }. $EXPR$ = expression, $END$ = final caret, $name$ = placeholder.', multiline: true, group: 'Templates', order: 11 }),
];

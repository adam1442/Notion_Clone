import type { Disposable } from '@/platform/types';
import { getSetting } from '@/features/settings/api';
import { registerSettings } from '@/features/settings/registry';
import type { SettingDefinition } from '@/features/settings/types';
import type { CleanupProfile, CleanupStepId } from './types';

export const STEP_META: Record<CleanupStepId, { label: string; hint: string; dotnet?: boolean; exts?: string[] }> = {
  trimWhitespace: { label: 'Trim trailing whitespace', hint: 'Text step, any file.' },
  finalNewline: { label: 'Insert final newline', hint: 'Text step, any file.' },
  lspFormat: { label: 'Reformat (language server)', hint: 'Open C# documents only — the server formats what it has open.', exts: ['.cs'] },
  organizeUsings: { label: 'Optimize usings (language server)', hint: 'Open C# documents only (source.organizeImports).', exts: ['.cs'] },
  dotnetWhitespace: { label: 'dotnet format whitespace', hint: 'Indentation / spacing / newlines per .editorconfig.', dotnet: true },
  dotnetStyle: { label: 'dotnet format style', hint: 'Code style rules (IDExxxx) at the chosen severity; can be slow.', dotnet: true },
  dotnetAnalyzers: { label: 'dotnet format analyzers', hint: 'Third-party / CA analyzer fixes; can be slow.', dotnet: true },
  xamlFormat: { label: 'Format XAML', hint: 'The built-in XAML formatter (refuses files with syntax errors).', exts: ['.xaml'] },
  editorconfigOnly: { label: 'dotnet format (.editorconfig-driven only)', hint: 'Whitespace + style + analyzers exactly as configured in .editorconfig (no --severity override).', dotnet: true },
};

export const ALL_STEPS = Object.keys(STEP_META) as CleanupStepId[];

export const DEFAULT_PROFILES: CleanupProfile[] = [
  { id: 'quick', name: 'Quick (whitespace + usings)', steps: ['trimWhitespace', 'finalNewline', 'organizeUsings'], severity: 'warn', diagnostics: '' },
  { id: 'standard', name: 'Standard', steps: ['trimWhitespace', 'finalNewline', 'lspFormat', 'organizeUsings', 'dotnetWhitespace', 'xamlFormat'], severity: 'warn', diagnostics: '' },
  { id: 'full', name: 'Full', steps: ['trimWhitespace', 'finalNewline', 'lspFormat', 'organizeUsings', 'dotnetWhitespace', 'dotnetStyle', 'dotnetAnalyzers', 'xamlFormat'], severity: 'info', diagnostics: '' },
];

const CAT = ['Editor', 'Code Cleanup'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });

/** Called from the plugin's `register()` so the definitions disappear again when the plugin is disabled. */
export const registerCleanupSettings = (): Disposable => registerSettings([
  d('format.onSave', 'enum', 'off', 'Format on save', {
    enum: ['off', 'lsp', 'lsp+usings', 'dotnetFormatWhitespace'],
    enumLabels: { off: 'Off', lsp: 'Language server (recommended)', 'lsp+usings': 'Language server + optimize usings', dotnetFormatWhitespace: 'dotnet format whitespace (after save, slow)' },
    group: 'Format on save', order: 1,
    description: 'Saving is never blocked: the language-server formatter has a 3 s limit and is skipped when the server is not ready. “dotnet format whitespace” runs after the file was saved (a few seconds per save on weak machines) and reloads the file if it changed.',
  }),
  d('cleanup.profiles', 'custom', DEFAULT_PROFILES, 'Cleanup profiles', { visibleWhen: () => false }),
  d('cleanup.defaultProfile', 'string', 'standard', 'Default cleanup profile', { visibleWhen: () => false }),
]);

export function getProfiles(): CleanupProfile[] {
  const raw = getSetting<unknown>('cleanup.profiles');
  if (!Array.isArray(raw)) return DEFAULT_PROFILES;
  const ok = raw.filter((p): p is CleanupProfile => !!p && typeof p === 'object' && typeof (p as CleanupProfile).id === 'string' && Array.isArray((p as CleanupProfile).steps));
  return ok.length ? ok : DEFAULT_PROFILES;
}

export function getProfile(id?: string): CleanupProfile {
  const all = getProfiles();
  return all.find((p) => p.id === (id ?? getSetting<string>('cleanup.defaultProfile'))) ?? all[0];
}

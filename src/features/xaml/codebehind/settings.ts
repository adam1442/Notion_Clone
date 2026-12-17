import { getSetting } from '@/features/settings/api';
import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Languages & Frameworks', 'XAML', 'Code-behind'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, description: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  key, type, default: def, title, description, category: CAT, scope: 'app', ...extra,
});

export type AutoSync = 'off' | 'onOpen' | 'onSave';

export const CODEBEHIND_DEFINITIONS: SettingDefinition[] = [
  d('xaml.generated.autoSync', 'enum', 'onSave', 'Generate XAML code automatically', 'WPF generates the x:Name fields and InitializeComponent() at build time (obj/…/*.g.i.cs). “onOpen”: check when a WPF project is opened and regenerate if the files are missing or stale. “onSave”: additionally regenerate when a saved XAML file changed its names, x:Class or event handlers. Never runs while typing and is skipped in Power Save Mode.', { enum: ['off', 'onOpen', 'onSave'], group: 'Generated code' }),
  d('xaml.generated.timeoutSeconds', 'number', 120, 'Generation timeout (seconds)', 'Upper bound for each MSBuild step (restore, design-time markup compile, fallback build).', { min: 20, max: 900, step: 10, unit: 's', group: 'Generated code' }),
  d('xaml.generated.restartServerIfNeeded', 'boolean', true, 'Restart the C# language server if it does not pick up generated code', 'Last escalation step after file notifications and a project re-open did not help. At most once every 5 minutes.', { group: 'Generated code' }),
  d('xaml.codebehind.fallback', 'boolean', true, 'Editor fallback for XAML names', 'In code-behind files: completion of x:Name fields and their properties/events, hover and go-to-definition even when the language server does not know the generated code yet. Steps aside once the server resolves the names.', { group: 'Fallback layer' }),
  d('xaml.codebehind.suppressGeneratedNameErrors', 'boolean', true, 'Downgrade “name does not exist” for XAML names', 'CS0103 / CS1061 / CS0117 on x:Name fields and InitializeComponent become hints (“generated at build from XAML”) while the generated code is not visible to the server. Turn off to see the raw compiler diagnostics.', { group: 'Fallback layer', visibleWhen: (get) => get('xaml.codebehind.fallback') !== false }),
];

const read = <T,>(key: string, fallback: T): T => {
  try {
    const v = getSetting<T>(key);
    return v === undefined || v === null ? fallback : v;
  } catch {
    return fallback;
  }
};

export interface CodeBehindSettings {
  autoSync: AutoSync;
  timeoutSeconds: number;
  restartServerIfNeeded: boolean;
  fallback: boolean;
  suppress: boolean;
}

export const getCodeBehindSettings = (): CodeBehindSettings => ({
  autoSync: read<AutoSync>('xaml.generated.autoSync', 'onSave'),
  timeoutSeconds: Math.max(20, read('xaml.generated.timeoutSeconds', 120)),
  restartServerIfNeeded: read('xaml.generated.restartServerIfNeeded', true),
  fallback: read('xaml.codebehind.fallback', true),
  suppress: read('xaml.codebehind.suppressGeneratedNameErrors', true),
});

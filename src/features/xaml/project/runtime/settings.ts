import { getSetting } from '@/features/settings/api';
import type { SettingDefinition } from '@/features/settings/types';
import type { Sev } from '../../service/types';

const CAT = ['Editor', 'XAML', 'Project intelligence'];
const sevEnum = ['off', 'hint', 'warning', 'error'] as const;
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, description: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  key, type, default: def, title, description, category: CAT, scope: 'app', group: 'WPF project', ...extra,
});

/** `xaml.project.*` — the C# declaration index and everything built on it (agent X2). */
export const PROJECT_DEFINITIONS: SettingDefinition[] = [
  d('xaml.project.enabled', 'boolean', true, 'Enable project intelligence', 'Index the WPF project (C# types, view models, resources, code-behind) so XAML completion, diagnostics and navigation understand your own types. Indexing starts after the first XAML file opens.'),
  d('xaml.project.maxIndexedFiles', 'number', 3000, 'Maximum indexed C# files', 'Upper bound for the C# files read into the lightweight index (files above 1 MB are always skipped). Lower it on weak hardware.', { min: 100, max: 20000, step: 100 }),
  d('xaml.project.bindingDiagnostics', 'enum', 'hint', 'Binding path diagnostics', 'Severity for binding path segments that do not exist on a fully resolved, closed source type. Open types (unknown base classes) are never reported.', { enum: sevEnum }),
  d('xaml.project.resourceDiagnostics', 'enum', 'warning', 'Resource diagnostics', 'Severity for StaticResource/DynamicResource keys that are not visible from where they are used, forward references and converter type mismatches.', { enum: sevEnum }),
  d('xaml.project.owningProjectOnly', 'boolean', true, 'Index only the owning project', 'Ignore sources of other projects that happen to live in subfolders of the owning project.'),
  d('xaml.project.includeReferencedProjects', 'boolean', true, 'Include referenced projects', 'Also index ProjectReferences of the owning project (their types and resource dictionaries).'),
];

const read = <T,>(key: string, fallback: T): T => {
  try {
    const v = getSetting<T>(key);
    return v === undefined || v === null ? fallback : v;
  } catch {
    return fallback;
  }
};

export interface RuntimeSettings {
  enabled: boolean;
  maxFiles: number;
  bindingDiagnostics: Sev;
  resourceDiagnostics: Sev;
  owningOnly: boolean;
  includeRefs: boolean;
}

export function getRuntimeSettings(): RuntimeSettings {
  return {
    enabled: read('xaml.project.enabled', true),
    maxFiles: read('xaml.project.maxIndexedFiles', 3000),
    bindingDiagnostics: read<Sev>('xaml.project.bindingDiagnostics', 'hint'),
    resourceDiagnostics: read<Sev>('xaml.project.resourceDiagnostics', 'warning'),
    owningOnly: read('xaml.project.owningProjectOnly', true),
    includeRefs: read('xaml.project.includeReferencedProjects', true),
  };
}

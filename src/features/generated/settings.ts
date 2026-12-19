import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Tools', 'Generated Sources'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });

/** `generated.*` — rendered by Settings ▸ Tools ▸ Generated Sources. */
export const GENERATED_DEFINITIONS: SettingDefinition[] = [
  d('generated.showNode', 'boolean', true, 'Show the “Generated” node under each project', { description: 'Read-only list of compiler / markup / source-generator output found in obj/. Nothing is scanned until the node is expanded.', group: 'Explorer', order: 1 }),
  d('generated.readOnly', 'boolean', true, 'Open generated files read-only', { description: 'Applies to *.g.cs, *.g.i.cs, *.AssemblyInfo.cs, *.GlobalUsings.g.cs and generator output below obj/. A “Generated — do not edit” banner is shown.', group: 'Editor', order: 2 }),
  d('generated.autoRefresh', 'boolean', true, 'Refresh after builds', { description: 'Watches obj/ of projects whose Generated node is expanded (max 3 projects) and refreshes after a build finishes. Turn off on very slow disks.', group: 'Explorer', order: 3 }),
  d('generated.refreshThrottleMs', 'number', 1500, 'Refresh throttle', { min: 300, max: 15000, step: 100, unit: 'ms', group: 'Explorer', order: 4 }),
  d('generated.maxFiles', 'number', 1500, 'Largest number of files listed per project', { min: 50, max: 10000, step: 50, group: 'Explorer', order: 5 }),
  d('generated.serverDocuments', 'boolean', true, 'Open source-generated documents from the language server', { description: 'When the Roslyn server reports a roslyn-source-generated: location (Go to Definition into a generator output), its text is fetched and shown read-only. Not verified on a real server — see docs/GENERATED_SOURCES.md.', group: 'Language server', order: 6, experimental: true }),
];

import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Tools', 'Entity Framework'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });

/** `ef.*` — rendered by Settings ▸ Tools ▸ Entity Framework. */
export const EF_DEFINITIONS: SettingDefinition[] = [
  d('ef.toolLocation', 'enum', 'auto', 'dotnet-ef tool location', { enum: ['auto', 'portable', 'dotnet'], enumLabels: { auto: 'Automatic (portable first, then dotnet ef)', portable: 'Portable folder only (<data>/tools/dotnet-ef)', dotnet: '“dotnet ef” only (local manifest or global)' }, description: 'The portable tool is installed with “dotnet tool install dotnet-ef --tool-path”, so no global state is touched.', group: 'Tool', order: 1 }),
  d('ef.toolVersion', 'string', '', 'dotnet-ef version to install', { description: 'Empty = latest. Pin a version matching your EF Core package (for example 8.0.11) when the newest tool needs a newer .NET SDK/runtime.', group: 'Tool', order: 2 }),
  d('ef.defaultProject', 'string', '', 'Default DbContext project', { scope: 'workspace', description: 'Project file path; filled when you pick a project in the Entity Framework window.', group: 'Defaults (this workspace)', order: 10 }),
  d('ef.defaultStartupProject', 'string', '', 'Default startup project', { scope: 'workspace', group: 'Defaults (this workspace)', order: 11 }),
  d('ef.defaultContext', 'string', '', 'Default DbContext class', { scope: 'workspace', group: 'Defaults (this workspace)', order: 12 }),
  d('ef.migrationsDir', 'string', 'Migrations', 'Migrations output directory', { description: 'Relative to the DbContext project. Used as the default of “Add Migration…” and for Local History snapshots.', scope: 'workspace', group: 'Commands', order: 20 }),
  d('ef.noBuild', 'boolean', false, 'Pass --no-build', { description: 'Skip the build EF performs before each command. Only safe when the startup project was just built in the same configuration.', group: 'Commands', order: 21 }),
  d('ef.verbose', 'boolean', false, 'Pass --verbose', { group: 'Commands', order: 22 }),
  d('ef.extraArgs', 'string', '', 'Extra arguments', { description: 'Appended to every dotnet ef command (quotes are honoured). Example: --no-color', group: 'Commands', order: 23 }),
  d('ef.confirmDestructive', 'boolean', true, 'Confirm destructive actions', { description: 'Remove migration and Update Database ask for confirmation. Drop Database always asks twice, regardless of this setting.', group: 'Safety', order: 30 }),
  d('ef.snapshotBeforeChange', 'boolean', true, 'Snapshot migration files to Local History before changing them', { group: 'Safety', order: 31 }),
  d('ef.logLines', 'number', 5000, 'Log buffer', { min: 500, max: 50000, step: 500, unit: 'lines', group: 'Limits', order: 40 }),
];

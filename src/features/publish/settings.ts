import type { SettingDefinition } from '@/features/settings/types';

const PAGE = ['Build, Execution, Deployment', 'Publish'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, description: string, group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({
  key, type, default: def, title, description, category: PAGE, scope: 'app', group, ...extra,
});

/** Declarative settings of the Publish wizard (rendered by the settings registry). */
export const PUBLISH_DEFINITIONS: SettingDefinition[] = [
  d('publish.autoRestore', 'boolean', true, 'Run “dotnet restore -r <RID>” before publishing', 'A RuntimeIdentifier needs matching runtime assets in obj/project.assets.json; restoring first avoids NETSDK1047.', 'Run'),
  d('publish.revealPanel', 'boolean', true, 'Open the Publish window when a publish starts', 'Failures always bring it forward.', 'Run'),
  d('publish.logLines', 'number', 5000, 'Log buffer (lines)', 'Older lines are dropped; keeps memory bounded on weak machines.', 'Run', { min: 500, max: 50000, step: 500 }),
  d('publish.smokeSeconds', 'number', 5, 'Smoke-launch wait (seconds)', 'The published exe is started, left running this long and then killed (process tree).', 'After publish', { min: 2, max: 60 }),
  d('publish.topFiles', 'number', 12, 'Largest files shown in the summary', 'Size summary table length.', 'After publish', { min: 5, max: 50 }),
];

import type { Disposable } from '@/platform/types';
import { getSetting } from '@/features/settings/api';
import { registerSettings } from '@/features/settings/registry';
import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Editor', 'Local History'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });

export const DEFAULT_IGNORE = ['bin', 'obj', '.git', 'node_modules', '.vs'];

export const HISTORY_DEFS: readonly SettingDefinition[] = [
  d('history.enabled', 'boolean', true, 'Keep local history', { description: 'Automatic snapshots of edited files (save, external change, before refactorings / cleanup / Git operations).', group: 'General', order: 1 }),
  d('history.snapshotMode', 'enum', 'onSave', 'Snapshot mode', { enum: ['onSave', 'interval'], enumLabels: { onSave: 'On save and before risky operations', interval: 'Also every N minutes of dirty editing' }, group: 'General', order: 2, description: 'Autosave “on window blur” saves often and therefore creates many revisions; identical content is never stored twice.' }),
  d('history.intervalMinutes', 'number', 5, 'Interval (minutes)', { min: 1, max: 120, unit: 'min', group: 'General', order: 3, visibleWhen: (g) => g('history.snapshotMode') === 'interval' }),
  d('history.includeUntracked', 'boolean', true, 'Include files that Git does not track', { group: 'General', order: 4, description: 'When off, untracked files of a Git repository are skipped.' }),
  d('history.includeOutside', 'boolean', true, 'Include files outside the workspace', { group: 'General', order: 5 }),
  d('history.maxFileKB', 'number', 2048, 'Largest file kept', { min: 16, max: 51200, unit: 'KB', group: 'Retention', order: 10 }),
  d('history.maxRevisions', 'number', 50, 'Revisions per file', { min: 2, max: 1000, group: 'Retention', order: 11 }),
  d('history.maxAgeDays', 'number', 30, 'Keep revisions for', { min: 1, max: 3650, unit: 'days', group: 'Retention', order: 12, description: 'Labelled revisions and the newest revision of every file are never pruned by age.' }),
  d('history.maxTotalMB', 'number', 300, 'Total size cap', { min: 10, max: 20000, unit: 'MB', group: 'Retention', order: 13, description: 'Oldest revisions are removed first (idle time) when the cap is exceeded.' }),
  d('history.ignore', 'string[]', DEFAULT_IGNORE, 'Ignored folders / patterns', { multiline: true, group: 'Retention', order: 14, description: 'One entry per line: a folder name (bin) or a file pattern (*.min.js).' }),
];

/** Called from the plugin's `register()` so the definitions disappear again when the plugin is disabled. */
export const registerHistorySettings = (): Disposable => registerSettings(HISTORY_DEFS);

export interface HistoryConfig {
  enabled: boolean;
  mode: 'onSave' | 'interval';
  intervalMinutes: number;
  includeUntracked: boolean;
  includeOutside: boolean;
  maxFileBytes: number;
  maxRevisions: number;
  maxAgeMs: number;
  maxTotalBytes: number;
  ignore: string[];
}

export function historyConfig(): HistoryConfig {
  return {
    enabled: getSetting<boolean>('history.enabled'),
    mode: getSetting<'onSave' | 'interval'>('history.snapshotMode'),
    intervalMinutes: getSetting<number>('history.intervalMinutes'),
    includeUntracked: getSetting<boolean>('history.includeUntracked'),
    includeOutside: getSetting<boolean>('history.includeOutside'),
    maxFileBytes: getSetting<number>('history.maxFileKB') * 1024,
    maxRevisions: getSetting<number>('history.maxRevisions'),
    maxAgeMs: getSetting<number>('history.maxAgeDays') * 86_400_000,
    maxTotalBytes: getSetting<number>('history.maxTotalMB') * 1024 * 1024,
    ignore: getSetting<string[]>('history.ignore'),
  };
}

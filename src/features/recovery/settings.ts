import { getSetting } from '@/features/settings/api';
import { registerSettings } from '@/features/settings/registry';
import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Editor', 'Hot Exit & Recovery'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });

export type HotExit = 'off' | 'remember';

registerSettings([
  d('files.hotExit', 'enum', 'off', 'Hot exit', {
    enum: ['off', 'remember'],
    enumLabels: { off: 'Off — always ask (Save / Don’t Save / Cancel)', remember: 'Remember — keep unsaved buffers and restore them at the next start without asking' },
    group: 'Closing', order: 1,
    description: 'Both modes use the same dirty-buffer journal. With “Off” the journal is only used to offer recovery after a crash.',
  }),
  d('recovery.journalDelaySec', 'number', 4, 'Journal delay after the last edit', { min: 2, max: 30, unit: 's', group: 'Journal', order: 2, description: 'Dirty buffers are written (atomically, in idle time) this long after you stop typing. Autosave “on window blur” keeps the journal almost empty; “after delay” saves, which also removes the entry.' }),
  d('recovery.maxTotalMB', 'number', 50, 'Journal size cap', { min: 5, max: 1000, unit: 'MB', group: 'Journal', order: 3, description: 'When the cap is reached new journal writes are skipped (a warning is shown once).' }),
]);

export const hotExitMode = (): HotExit => getSetting<HotExit>('files.hotExit');
export const journalDelayMs = (): number => getSetting<number>('recovery.journalDelaySec') * 1000;
export const journalCapBytes = (): number => getSetting<number>('recovery.maxTotalMB') * 1024 * 1024;

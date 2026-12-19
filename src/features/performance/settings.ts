import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Tools', 'Performance Monitor'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });

/** `performance.*` — rendered by Settings ▸ Tools ▸ Performance Monitor. */
export const PERFORMANCE_DEFINITIONS: SettingDefinition[] = [
  d('performance.intervalMs', 'number', 2000, 'Sampling interval', { min: 1000, max: 10000, step: 500, unit: 'ms', description: 'Only used while the Performance window is open and a session is running. Power Save Mode uses at least 3000 ms.', group: 'Sampling', order: 1 }),
  d('performance.windowMinutes', 'number', 5, 'History length', { min: 1, max: 15, step: 1, unit: 'min', description: 'Ring buffer: older samples are overwritten, memory stays constant.', group: 'Sampling', order: 2 }),
  d('performance.cpuScale', 'enum', 'machine', 'CPU percentage is relative to', { enum: ['machine', 'core'], enumLabels: { machine: 'the whole machine (like Task Manager)', core: 'one core (can exceed 100 %)' }, group: 'Sampling', order: 3 }),
  d('performance.autoSelect', 'boolean', true, 'Follow the newest running session', { description: 'Switches to the newest Run/Debug session automatically when none is selected.', group: 'Sampling', order: 4 }),
  d('performance.counters.autoStart', 'boolean', false, '.NET counters: start automatically with the session', { description: 'Needs dotnet-counters. Off by default: the tool attaches to the process and costs CPU on weak machines.', group: '.NET counters', order: 10 }),
  d('performance.counters.path', 'path', '', 'dotnet-counters executable', { description: 'Leave empty to use <data>/tools/dotnet-counters, then PATH, then ~/.dotnet/tools.', group: '.NET counters', order: 11 }),
  d('performance.counters.version', 'string', '', 'dotnet-counters version to install', { description: 'Empty = latest. Pin a version when the latest needs a newer SDK.', group: '.NET counters', order: 12 }),
  d('performance.counters.intervalSec', 'number', 2, 'Counter refresh interval', { min: 1, max: 10, step: 1, unit: 's', group: '.NET counters', order: 13 }),
  d('performance.leakTool', 'string', '', 'Leak-hunting external tool', { description: 'Name or id of a tool defined in Settings ▸ Tools ▸ External Tools (for example one that runs dotnet-gcdump collect -p $PID). It gets a button in the Performance window help.', group: 'Leak hunting', order: 20 }),
];

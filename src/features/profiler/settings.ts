import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Tools', 'Profiler'];
// Scope 'app' on purpose: a workspace settings file must never choose which executable is started.
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', group, ...extra });

export const PROFILER_DEFINITIONS: SettingDefinition[] = [
  d('profiler.enabled', 'boolean', true, 'Enable the profiler', 'General', { description: 'The profiler component only runs while you use it.' }),
  d('profiler.mode', 'enum', 'simple', 'View mode', 'General', { enum: ['simple', 'advanced'], description: 'Simple explains problems in plain language. Advanced also shows every table and option.' }),
  d('profiler.hostPath', 'path', '', 'Profiler component', 'General', { description: 'Empty = <app folder>\\tools\\profiler-host\\ProfilerHost.exe. Needs the .NET 10 runtime or newer.' }),
  d('profiler.idleStopMinutes', 'number', 3, 'Stop the profiler after N idle minutes', 'General', { min: 1, max: 60, step: 1, unit: 'min' }),
  d('profiler.defaultDurationSeconds', 'number', 30, 'Recording length', 'Recording', { min: 5, max: 300, step: 5, unit: 's' }),
  d('profiler.maxDurationSeconds', 'number', 300, 'Longest allowed recording', 'Recording', { min: 30, max: 1800, step: 30, unit: 's' }),
  d('profiler.bufferMB', 'number', 64, 'Event buffer inside your app', 'Recording', { min: 16, max: 256, step: 16, unit: 'MB', description: 'Memory the .NET runtime may use in the profiled app to queue events. Smaller saves memory but can lose events.' }),
  d('profiler.sessionQuotaMB', 'number', 2048, 'Disk space for saved sessions', 'Storage', { min: 256, max: 20480, step: 256, unit: 'MB', description: 'The oldest sessions are deleted first.' }),
];

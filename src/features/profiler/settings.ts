import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Tools', 'Profiler'];
// Scope 'app' on purpose: a workspace settings file must never choose which executable is started.
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, group: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', group, ...extra });

export const PROFILER_DEFINITIONS: SettingDefinition[] = [
  d('profiler.enabled', 'boolean', true, 'Enable the profiler', 'Basic', { description: 'The profiler component only runs while you use it.' }),
  d('profiler.mode', 'enum', 'simple', 'View mode', 'Basic', { enum: ['simple', 'advanced'], description: 'Simple explains problems in plain language. Advanced also shows every table and option.' }),
  d('profiler.hostPath', 'path', '', 'Profiler component', 'Advanced', { description: 'Empty = <app folder>\\tools\\profiler-host\\ProfilerHost.exe. Needs the .NET 8 runtime or newer.' }),
  d('profiler.idleStopMinutes', 'number', 3, 'Stop the profiler after N idle minutes', 'Advanced', { min: 1, max: 60, step: 1, unit: 'min' }),
  d('profiler.defaultDurationSeconds', 'number', 30, 'Recording length', 'Basic', { min: 5, max: 300, step: 5, unit: 's' }),
  d('profiler.maxDurationSeconds', 'number', 300, 'Longest allowed recording', 'Advanced', { min: 30, max: 1800, step: 30, unit: 's' }),
  d('profiler.bufferMB', 'number', 64, 'Event buffer inside your app', 'Advanced', { min: 16, max: 256, step: 16, unit: 'MB', description: 'Memory the .NET runtime may use in the profiled app to queue events. Smaller saves memory but can lose events.' }),
  d('profiler.sessionQuotaMB', 'number', 2048, 'Disk space for saved sessions', 'Advanced', { min: 256, max: 20480, step: 256, unit: 'MB', description: 'The oldest sessions are deleted first.' }),
  d('profiler.lowMemoryMode', 'enum', 'auto', 'Low-memory mode', 'Basic', { enum: ['auto', 'on', 'off'], enumLabels: { auto: 'Automatic', on: 'On', off: 'Off' }, description: 'Smaller buffers, shorter recordings and type-only snapshots. Automatic: on PCs with 4 GB or less, or under 1.5 GB free.' }),
  d('profiler.memory.showStringValues', 'boolean', false, 'Show text stored in your app’s memory', 'Advanced', { description: 'Off: object lists and fields hide text values, which can contain passwords or personal data.' }),
  // IDE integration (Agent 11)
  d('profiler.editor.overlay', 'boolean', true, 'Show results in the editor', 'Basic', { description: 'Heat bars next to methods, CodeLens and hover cards for the recording that is open in the Profiler.' }),
  d('profiler.problems.show', 'boolean', true, 'Show findings in Problems', 'Basic', { description: 'Findings of the open recording appear under the source “Profiler”. They are never build errors.' }),
  d('profiler.editor.healthyLens', 'boolean', true, 'Mark healthy methods (✔)', 'Editor', { description: 'Shows “✔ healthy” above methods that ran and have no finding.' }),
  d('profiler.editor.maxLenses', 'number', 40, 'Most CodeLens lines per file', 'Editor', { min: 1, max: 300, step: 5 }),
  d('profiler.explorer.badges', 'boolean', true, 'Badges in the Explorer', 'Editor', { description: 'Small “hot” / finding-count marks on files and folders.' }),
  d('profiler.problems.criticalAs', 'enum', 'warning', 'Critical findings appear as', 'Problems', { enum: ['warning', 'info', 'error'], enumLabels: { warning: 'Warning', info: 'Information', error: 'Error' }, description: 'Profiler findings are advice, so “Warning” is the default.' }),
  d('profiler.problems.countInStatusBar', 'boolean', false, 'Count findings in the status bar', 'Problems', { description: 'Off: the error / warning counters only count build and language-server problems.' }),
  d('profiler.statusBar.gauge', 'boolean', true, 'Live CPU / memory in the status bar', 'Editor', { description: 'Shown only while your app runs under the profiler.' }),
];

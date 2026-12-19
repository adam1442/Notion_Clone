import type { SettingDefinition } from '@/features/settings/types';

const CAT = ['Build, Execution, Deployment', 'Hot Reload'];
const d = (key: string, type: SettingDefinition['type'], def: unknown, title: string, extra: Partial<SettingDefinition> = {}): SettingDefinition => ({ key, type, default: def, title, category: CAT, scope: 'app', ...extra });

/** `hotReload.*` — rendered by Settings ▸ Build, Execution, Deployment ▸ Hot Reload. */
export const HOT_RELOAD_DEFINITIONS: SettingDefinition[] = [
  d('hotReload.enabled', 'boolean', true, 'Offer “Run with Hot Reload (dotnet watch)”', { description: 'Adds the run mode to the Run menu, the run configuration editor and the status bar. Not available while a debug session is active.', group: 'General', order: 1 }),
  d('hotReload.restartOnly', 'boolean', false, 'Restart-only mode (--no-hot-reload)', { description: 'dotnet watch rebuilds and restarts the app on every change instead of applying edits to the running process.', group: 'General', order: 2 }),
  d('hotReload.rudeEdit', 'enum', 'restart', 'When a change cannot be applied (rude edit)', { enum: ['restart', 'ask'], enumLabels: { restart: 'Restart automatically (--non-interactive)', ask: 'Ask me (Restart / Keep running)' }, description: 'Automatic restart suppresses dotnet watch’s prompt. “Ask” answers the prompt through the Hot Reload status bar item (needs stdin; verify on your SDK).', group: 'General', order: 3 }),
  d('hotReload.saveTrigger', 'enum', 'onSave', 'Apply changes', { enum: ['onSave', 'autosaveAfterDelay', 'manual'], enumLabels: { onSave: 'When I save (Ctrl+S)', autosaveAfterDelay: 'Autosave after the editor delay', manual: 'Only with “Apply Hot Reload Changes”' }, description: 'dotnet watch reacts to files on disk. “Autosave” saves modified project files after the Editor ▸ Save autosave delay; only files you changed are ever saved.', group: 'Saving', order: 4 }),
  d('hotReload.xamlChangeBehavior', 'enum', 'restart', 'After a XAML change', { enum: ['restart', 'ignore', 'rebuildOnDemand'], enumLabels: { restart: 'Rebuild and restart the app', ignore: 'Ignore (apply on next restart)', rebuildOnDemand: 'Offer “Rebuild & Restart” in the status bar' }, description: 'XAML Hot Reload is a Visual Studio feature; dotnet watch is not assumed to apply XAML edits. If dotnet watch itself reacts to the file, this setting is not used.', group: 'XAML', order: 5 }),
  d('hotReload.xamlDetectMs', 'number', 2500, 'Wait for dotnet watch to react to a XAML save', { min: 500, max: 15000, step: 250, unit: 'ms', group: 'XAML', order: 6 }),
  d('hotReload.verbosity', 'enum', 'normal', 'dotnet watch verbosity', { enum: ['quiet', 'normal', 'verbose'], description: 'Verbose output is larger but helps when a message is not recognized.', group: 'Process', order: 7 }),
  d('hotReload.lowMemory', 'boolean', true, 'Low-memory flags', { description: 'Forwards --disable-build-servers and -p:UseSharedCompilation=false to dotnet run so no build servers stay resident. Turn off if your SDK rejects them.', group: 'Process', order: 8 }),
  d('hotReload.extraArgs', 'string', '', 'Extra dotnet watch arguments', { description: 'Appended before “--”, e.g. --verbose or -p:Foo=Bar.', group: 'Process', order: 9 }),
];
